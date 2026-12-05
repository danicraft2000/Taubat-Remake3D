// Árvores instanciadas: copa larga (0), palmeira (1), ipê florido (2) e eucalipto (3).
// Copas feitas de "cartões" de folhagem com transparência recortada e normais esféricas.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function trunk(h, r0, r1, segs = 6) {
  const g = new THREE.CylinderGeometry(r1, r0, h, segs, 3, true);
  g.translate(0, h / 2, 0);
  return g;
}

function crownCards(n, c, rx, ry, size, seed) {
  const R = rng(seed);
  const parts = [];
  for (let k = 0; k < n; k++) {
    const g = new THREE.PlaneGeometry(size, size);
    const th = R() * Math.PI * 2;
    const ph = Math.acos(2 * R() - 1);
    const off = new THREE.Vector3(Math.sin(ph) * Math.cos(th) * rx * 0.62, Math.cos(ph) * ry * 0.55, Math.sin(ph) * Math.sin(th) * rx * 0.62);
    g.rotateX((R() - 0.5) * 1.4);
    g.rotateY(R() * Math.PI);
    g.translate(c.x + off.x, c.y + off.y, c.z + off.z);
    parts.push(g);
  }
  const m = mergeGeometries(parts);
  // normais esféricas a partir do centro da copa (iluminação volumétrica)
  const p = m.attributes.position, nn = m.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i) - c.x, (p.getY(i) - c.y) * 1.3, p.getZ(i) - c.z).normalize();
    nn.setXYZ(i, v.x, v.y, v.z);
  }
  return m;
}

function palmFronds(n, top, len, wid, seed) {
  const R = rng(seed);
  const parts = [];
  for (let k = 0; k < n; k++) {
    const seg = 4;
    const pos = [], uv = [], idx = [];
    const droop = 0.9 + R() * 0.8, lift = 0.5 + R() * 0.4;
    for (let s = 0; s <= seg; s++) {
      const t = s / seg;
      const a = t * len, y = lift * t * 2 - droop * t * t * 2;
      const w = wid * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.1)));
      pos.push(a, y, -w / 2, a, y, w / 2);
      uv.push(0, t, 1, t);
      if (s < seg) { const b = s * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.rotateX((R() - 0.5) * 0.5);
    g.rotateY((k / n) * Math.PI * 2 + R() * 0.3);
    g.translate(top.x, top.y, top.z);
    parts.push(g);
  }
  const m = mergeGeometries(parts);
  const nn = m.attributes.normal;
  for (let i = 0; i < nn.count; i++) { nn.setY(i, Math.abs(nn.getY(i)) * 0.6 + 0.4); }
  return m;
}

function withGroups(a, b) {
  a = a.index ? a.toNonIndexed() : a;
  b = b.index ? b.toNonIndexed() : b;
  for (const g of [a, b]) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  return mergeGeometries([a, b], true);
}

export function makeTreeKit(tex) {
  const bark = new THREE.MeshStandardMaterial({ map: tex.bark.albedo, normalMap: tex.bark.normal, roughness: 0.95 });
  const leaves = new THREE.MeshStandardMaterial({ map: tex.leaves.albedo, normalMap: tex.leaves.normal, alphaTest: 0.5,
    side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });
  const palm = new THREE.MeshStandardMaterial({ map: tex.palm.albedo, normalMap: tex.palm.normal, alphaTest: 0.45,
    side: THREE.DoubleSide, roughness: 0.8 });
  // ipê: luminância da folhagem tingida pela cor da instância (rosa, amarelo, roxo)
  const flowers = leaves.clone();
  flowers.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
vec4 sampledDiffuseColor = texture2D( map, vMapUv );
float lum = dot( sampledDiffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) );
diffuseColor.rgb *= vec3( clamp( lum * 3.2, 0.0, 1.0 ) );
diffuseColor.a *= sampledDiffuseColor.a;`);
  };
  flowers.customProgramCacheKey = () => 'flowers-v1';
  const white = bark.clone();
  white.color = new THREE.Color(0xd9d2c4);
  const geos = [
    withGroups(trunk(3.0, 0.24, 0.16), crownCards(14, new THREE.Vector3(0, 4.8, 0), 3.0, 2.4, 2.6, 11)),
    withGroups(trunk(8.5, 0.24, 0.18, 7), palmFronds(10, new THREE.Vector3(0, 8.4, 0), 3.6, 1.5, 7)),
    withGroups(trunk(2.8, 0.2, 0.13), crownCards(12, new THREE.Vector3(0, 4.4, 0), 2.8, 2.1, 2.4, 23)),
    withGroups(trunk(12.0, 0.26, 0.12), crownCards(16, new THREE.Vector3(0, 13.5, 0), 2.6, 4.4, 2.6, 31)),
  ];
  const mats = [[bark, leaves], [bark, palm], [bark, flowers], [white, leaves]];
  return { geos, mats, materials: [bark, leaves, palm, flowers, white] };
}

const GREENS = [0xffffff, 0xe6f0d8, 0xf4f8e8, 0xd4e4c4, 0xfff6dc].map((c) => new THREE.Color(c));
const BLOOMS = [0xff7ab6, 0xf6d040, 0xc58ae6, 0xff9ec8].map((c) => new THREE.Color(c));

// Cria até 4 InstancedMesh (um por tipo) para as árvores de um tile.
export function buildTileTrees(list, ox, oy, terrain, kit) {
  const by = [[], [], [], []];
  for (const t of list) by[Math.min(3, t[2] | 0)].push(t);
  const out = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  by.forEach((arr, type) => {
    if (!arr.length) return;
    const im = new THREE.InstancedMesh(kit.geos[type], kit.mats[type], arr.length);
    const R = rng(arr.length * 7919 + type * 31 + Math.round(ox));
    arr.forEach((t, i) => {
      const x = ox + t[0], y = oy + t[1];
      const sc = (t[3] || 100) / 100;
      p.set(x, terrain.height(x, y) - 0.15, -y);
      q.setFromAxisAngle(up, R() * Math.PI * 2);
      s.set(sc * (0.9 + R() * 0.2), sc * (0.9 + R() * 0.25), sc * (0.9 + R() * 0.2));
      m4.compose(p, q, s);
      im.setMatrixAt(i, m4);
      im.setColorAt(i, type === 2 ? BLOOMS[Math.floor(R() * BLOOMS.length)] : GREENS[Math.floor(R() * GREENS.length)]);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    out.push(im);
  });
  return out;
}
