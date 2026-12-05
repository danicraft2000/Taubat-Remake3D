// Edifícios vizinhos no WebGL: malha a partir dos arrays do worker e material de fachada com atlas
// (janela por vão de 3 m e pavimento), tinta por edifício e janelas acesas à noite.
import * as THREE from 'three';

function freeArray() { this.array = null; }

export function meshFromArrays(r, materials) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(r.position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(r.normal, 3, true));
  geo.setAttribute('uv', new THREE.BufferAttribute(r.uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(r.color, 3, true));
  geo.setAttribute('aCell', new THREE.BufferAttribute(r.cell, 2));
  for (const [start, count, mi] of r.groups) geo.addGroup(start, count, mi);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  // depois do envio à GPU a cópia em memória não é mais usada (os edifícios vizinhos não são clicáveis)
  for (const a of Object.values(geo.attributes)) a.onUpload(freeArray);
  const mesh = new THREE.Mesh(geo, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.count = r.count;
  return mesh;
}

export function roofMaterials(tex) {
  const mk = (t, extra = {}) => new THREE.MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, roughnessMap: t.orm,
    metalnessMap: t.orm, roughness: 1, metalness: 1, vertexColors: true, ...extra });
  return [mk(tex.roof_flat), mk(tex.roof_tile), mk(tex.metal_sheet)];
}

// Material das fachadas: amostra a célula do atlas (4x2) conforme o pavimento, tinge a parede
// (alfa do albedo = máscara de pintura) e acende janelas à noite (máscara de vidro x sorteio por janela).
export function facadeMaterial(tex, uniforms) {
  const m = new THREE.MeshStandardMaterial({
    map: tex.albedo, normalMap: tex.normal, roughnessMap: tex.orm, metalnessMap: tex.orm,
    emissiveMap: tex.glass, emissive: new THREE.Color(1.0, 0.78, 0.45), vertexColors: true,
    roughness: 1, metalness: 1,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;\nvarying vec2 vCell;\nvarying vec2 vFacadeUv;\nvarying vec3 vWPos;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvCell = aCell;\nvFacadeUv = uv;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uNight;
varying vec2 vCell;
varying vec2 vFacadeUv;
varying vec3 vWPos;
vec2 atlasUv;
vec2 atlasDx;
vec2 atlasDy;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec4 atlasTex(sampler2D t) { return textureGrad(t, atlasUv, atlasDx, atlasDy); }`)
      .replace('#include <map_fragment>', `
float floorIdx = floor(vFacadeUv.y);
float cellI = floorIdx < 1.0 ? vCell.x : vCell.y;
vec2 cellXY = vec2(mod(cellI, 4.0), 1.0 - floor(cellI / 4.0));
atlasUv = (cellXY + fract(vFacadeUv)) / vec2(4.0, 2.0);
atlasDx = dFdx(vFacadeUv) / vec2(4.0, 2.0);
atlasDy = dFdy(vFacadeUv) / vec2(4.0, 2.0);
vec4 sampledDiffuseColor = atlasTex(map);
diffuseColor.rgb *= sampledDiffuseColor.rgb * mix(vec3(1.0), vColor.rgb, sampledDiffuseColor.a);`)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * atlasTex(roughnessMap).g;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * atlasTex(metalnessMap).b;')
      .replace('#include <normal_fragment_maps>', `
vec3 mapN = atlasTex(normalMap).xyz * 2.0 - 1.0;
mapN.xy *= normalScale;
normal = normalize(tbn * mapN);`)
      .replace('#include <emissivemap_fragment>', `
float lit = step(0.62, hash12(floor(vec2(vFacadeUv.x, vFacadeUv.y) + floor(vWPos.xz * 0.05) * 17.0)));
totalEmissiveRadiance *= atlasTex(emissiveMap).r * lit * uNight * 2.2;`);
    // o referencial tangente vem das derivadas da UV contínua (a do atlas tem saltos entre janelas)
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace(/vNormalMapUv/g, 'vFacadeUv'));
  };
  m.customProgramCacheKey = () => 'facade-v1';
  return m;
}
