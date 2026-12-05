// Material do terreno: cor pintada (ground.jpg ao longe, tile de 0,5 m/px perto), detalhe de alta frequência
// escolhido pela própria cor (grama, asfalto, calçada, terra; normalizado pela cor média, então não altera o
// tom pintado), água lisa que reflete o céu e brilho noturno dos postes (mapa emissivo).
import * as THREE from 'three';

let shared = null;

// cor média linear de uma textura sRGB (para normalizar o detalhe)
export function averageColor(tex) {
  const img = tex.image;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const s = [0, 0, 0];
  for (let k = 0; k < d.length; k += 4) { s[0] += lin(d[k]); s[1] += lin(d[k + 1]); s[2] += lin(d[k + 2]); }
  const n = d.length / 4;
  return new THREE.Vector3(s[0] / n, s[1] / n, s[2] / n);
}

export function initTerrainShared(detail, uniforms, detailOn) {
  shared = {
    detailOn,
    uniforms: {
      uNight: uniforms.uNight,
      tGrass: { value: detail.grass }, tAsph: { value: detail.asphalt }, tPave: { value: detail.pavers }, tSoil: { value: detail.soil },
      uAvgGrass: { value: averageColor(detail.grass) }, uAvgAsph: { value: averageColor(detail.asphalt) },
      uAvgPave: { value: averageColor(detail.pavers) }, uAvgSoil: { value: averageColor(detail.soil) },
    },
  };
}

export function setTerrainDetail(on) {
  if (shared) shared.detailOn = on;
}

export function makeTerrainMaterial(map, night) {
  const m = new THREE.MeshStandardMaterial({
    map, emissiveMap: night, emissive: new THREE.Color(1.0, 0.7, 0.4), emissiveIntensity: 1.6,
    roughness: 0.95, metalness: 0,
  });
  const detail = shared.detailOn;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared.uniforms);
    if (detail) sh.defines = { ...(sh.defines || {}), TERRAIN_DETAIL: '' };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTWPos;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvTWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vTWPos;
uniform float uNight;
uniform sampler2D tGrass, tAsph, tPave, tSoil;
uniform vec3 uAvgGrass, uAvgAsph, uAvgPave, uAvgSoil;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
float waterW = 0.0;
{
  vec3 c = sqrt(max(diffuseColor.rgb, vec3(0.0)));
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  waterW = smoothstep(0.03, 0.07, c.b - max(c.r, c.g * 0.92)) * step(c.g, 0.42);
#ifdef TERRAIN_DETAIL
  float vd = length(vTWPos - cameraPosition);
  float fade = 1.0 - smoothstep(90.0, 320.0, vd);
  if (fade > 0.0) {
    vec2 wuv = vec2(vTWPos.x, -vTWPos.z);
    float green = smoothstep(0.015, 0.06, c.g - max(c.r, c.b));
    float grayW = (1.0 - smoothstep(0.035, 0.09, mx - mn)) * (1.0 - green);
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    float asph = grayW * (1.0 - smoothstep(0.36, 0.46, lum));
    float pave = grayW - asph;
    float soil = max(0.0, 1.0 - green - grayW);
    // duas escalas (uma girada) para disfarçar a repetição do ladrilho
    vec2 w2 = mat2(0.8, -0.6, 0.6, 0.8) * wuv * 0.27 + vec2(0.37, 0.71);
    vec3 d = (texture2D(tGrass, wuv * 0.22).rgb + texture2D(tGrass, w2 * 0.22).rgb) * 0.5 / uAvgGrass * green
           + (texture2D(tAsph, wuv * 0.2).rgb + texture2D(tAsph, w2 * 0.2).rgb) * 0.5 / uAvgAsph * asph
           + texture2D(tPave, wuv * 0.33).rgb / uAvgPave * pave
           + (texture2D(tSoil, wuv * 0.25).rgb + texture2D(tSoil, w2 * 0.25).rgb) * 0.5 / uAvgSoil * soil;
    d /= max(green + asph + pave + soil, 1e-3);
    d = mix(vec3(1.0), d, 0.75);
    diffuseColor.rgb *= mix(vec3(1.0), clamp(d, 0.4, 1.8), fade * (1.0 - waterW));
  }
#endif
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.06, waterW);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= texture2D(emissiveMap, vEmissiveMapUv).r * uNight;');
  };
  m.customProgramCacheKey = () => 'terrain-v1' + (detail ? 'd' : '');
  return m;
}
