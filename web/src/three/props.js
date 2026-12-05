// Mobiliário urbano instanciado: postes de iluminação, bancos, pontos de ônibus e semáforos (estáticos).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r, h, x, y, z, s = 8) => new THREE.CylinderGeometry(r, r, h, s).translate(x, y + h / 2, z);
const strip = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; };
const grouped = (...sets) => mergeGeometries(sets.map((arr) => mergeGeometries(arr.map(strip))), true);

export function makePropKit(tex, uniforms) {
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.5, metalness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.6, metalness: 0.4 });
  const wood = new THREE.MeshStandardMaterial({ map: tex.wood.albedo, roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fb8c8, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.45 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xf2efe8, emissive: new THREE.Color(1.0, 0.82, 0.55), emissiveIntensity: 0, roughness: 0.3 });
  const signal = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: new THREE.Color(0.9, 0.15, 0.1), emissiveIntensity: 0.6 });
  const kit = {
    materials: { metal, dark, wood, glass, lamp, signal },
    // poste de 8 m com braço de 1,8 m voltado para a via (+X local)
    lamp: { geo: grouped([cyl(0.09, 8.0, 0, 0, 0), box(1.9, 0.08, 0.08, 0.95, 7.95, 0)], [box(0.6, 0.14, 0.28, 1.9, 7.88, 0)]), mats: [metal, lamp] },
    bench: { geo: grouped([box(1.7, 0.06, 0.44, 0, 0.45, 0), box(1.7, 0.36, 0.05, 0, 0.72, -0.2)], [box(0.06, 0.45, 0.4, -0.75, 0.22, 0), box(0.06, 0.45, 0.4, 0.75, 0.22, 0)]), mats: [wood, dark] },
    stop: { geo: grouped([box(3.4, 0.08, 1.7, 0, 2.5, 0), cyl(0.05, 2.5, -1.55, 0, 0.75), cyl(0.05, 2.5, 1.55, 0, 0.75), cyl(0.05, 2.5, -1.55, 0, -0.75), cyl(0.05, 2.5, 1.55, 0, -0.75), box(3.0, 0.06, 0.4, 0, 0.45, -0.5)], [box(3.2, 1.9, 0.03, 0, 1.4, -0.8)]), mats: [metal, glass] },
    signal: { geo: grouped([cyl(0.07, 3.3, 0, 0, 0), box(0.3, 0.9, 0.25, 0, 3.6, 0)], [box(0.16, 0.16, 0.02, 0, 3.85, 0.13)]), mats: [dark, signal] },
  };
  kit.setNight = (f) => { lamp.emissiveIntensity = f * 4.0; };
  return kit;
}

export function buildTileProps(tile, ox, oy, terrain, kit) {
  const out = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const make = (spec, arr, angle) => {
    if (!arr.length) return;
    const im = new THREE.InstancedMesh(spec.geo, spec.mats, arr.length);
    arr.forEach((it, i) => {
      const x = ox + it[0], y = oy + it[1];
      p.set(x, terrain.height(x, y) - 0.05, -y);
      q.setFromAxisAngle(up, angle(it));
      m4.compose(p, q, one);
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    out.push(im);
  };
  const deg = (it) => ((it[2] || 0) / 100) * (Math.PI / 180);
  make(kit.lamp, tile.p || [], deg);
  const f = tile.f || [];
  make(kit.bench, f.filter((x) => x[3] === 0), deg);
  make(kit.stop, f.filter((x) => x[3] === 1), deg);
  make(kit.signal, f.filter((x) => x[3] === 2), deg);
  return out;
}
