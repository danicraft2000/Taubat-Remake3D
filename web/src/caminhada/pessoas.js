// Multidão instanciada: boneco low-poly (~300 triângulos) animado no vertex shader (passada, braços,
// balanço; poses de torcida, alongamento, sentado, aceno, beber água, aplauso), cores de pele, cabelo,
// calça e tênis sorteadas por pessoa, camiseta por instância. Dois níveis de detalhe e origem rebaseada
// perto da câmera (precisão de float32 a dezenas de km da origem). A sombra usa o mesmo movimento.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const POSE = { andar: 0, parado: 1, torcer: 2, alongar: 3, sentar: 4, acenar: 5, beber: 6, aplaudir: 7 };

// grupos de rotação (aPart): 0 corpo, 1 perna esq., 2 perna dir., 3 braço esq., 4 braço dir., 5 cabeça
// cores (aMat): 0 camiseta, 1 pele, 2 cabelo, 3 calça, 4 tênis, 5 boné
function part(geo, p, m) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal'].includes(k)) geo.deleteAttribute(k);
  const n = geo.attributes.position.count;
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(p), 1));
  geo.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(n).fill(m), 1));
  return geo;
}
const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// boneco de frente para +X local; esquerda = -Z
function humanGeometry(detail) {
  const parts = [];
  if (detail) {
    parts.push(part(B(0.22, 0.34, 0.36, 0, 1.27, 0), 0, 0));            // tronco
    parts.push(part(B(0.2, 0.2, 0.33, 0, 1.0, 0), 0, 3));               // quadril (calça)
    parts.push(part(B(0.2, 0.06, 0.38, 0, 1.43, 0), 0, 0));             // ombros
    parts.push(part(B(0.09, 0.08, 0.09, 0, 1.49, 0), 5, 1));            // pescoço
    parts.push(part(new THREE.SphereGeometry(0.105, 8, 6).scale(1, 1.12, 0.95).translate(0.01, 1.62, 0), 5, 1)); // cabeça
    parts.push(part(new THREE.SphereGeometry(0.112, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1.02, 1.0, 0.98).translate(-0.005, 1.635, 0), 5, 2)); // cabelo
    parts.push(part(new THREE.CylinderGeometry(0.118, 0.118, 0.05, 10).translate(0.0, 1.71, 0), 5, 5)); // boné (copa)
    parts.push(part(B(0.12, 0.015, 0.16, 0.1, 1.695, 0), 5, 5));        // aba
    for (const side of [-1, 1]) {
      const z = side * 0.095, lp = side < 0 ? 1 : 2, ap = side < 0 ? 3 : 4;
      parts.push(part(B(0.14, 0.44, 0.13, 0, 0.7, z), lp, 3));          // coxa
      parts.push(part(B(0.12, 0.42, 0.11, 0, 0.29, z), lp, 3));         // canela
      parts.push(part(B(0.25, 0.08, 0.11, 0.05, 0.04, z), lp, 4));      // tênis
      const za = side * 0.235;
      parts.push(part(B(0.1, 0.24, 0.1, 0, 1.31, za), ap, 0));          // manga
      parts.push(part(B(0.08, 0.36, 0.08, 0, 1.01, za), ap, 1));        // antebraço e mão
    }
  } else {
    parts.push(part(B(0.22, 0.62, 0.38, 0, 1.15, 0), 0, 0));
    parts.push(part(B(0.18, 0.22, 0.18, 0.01, 1.6, 0), 5, 1));
    parts.push(part(B(0.18, 0.06, 0.2, 0, 1.73, 0), 5, 2));
    for (const side of [-1, 1]) parts.push(part(B(0.13, 0.86, 0.13, 0, 0.43, side * 0.095), side < 0 ? 1 : 2, 3));
  }
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
}

const VERT_PARS = `
attribute float aPart;
attribute float aMat;
attribute float aSeed;
attribute vec3 aShirt;
attribute vec4 aAnim;
varying vec3 vPCol;
vec3 rotZ(vec3 p, vec3 c, float a) { vec3 q = p - c; float s = sin(a), co = cos(a); return c + vec3(q.x * co - q.y * s, q.x * s + q.y * co, q.z); }
vec3 rotX(vec3 p, vec3 c, float a) { vec3 q = p - c; float s = sin(a), co = cos(a); return c + vec3(q.x, q.y * co - q.z * s, q.y * s + q.z * co); }
float h1(float n) { return fract(sin(n * 91.345 + 3.17) * 43758.5453); }
// ângulos da pose: x = perna (eixo Z), y = braço (eixo Z), z = braço (eixo X), w = inclinação do tronco; lift = sobe/desce
vec4 poseAng(float side, out float lift) {
  float ph = aAnim.x, amp = aAnim.y, pose = aAnim.z;
  float legA = 0.0, armA = 0.0, armX = 0.0, lean = 0.0;
  lift = 0.0;
  float sw = sin(ph);
  bool left = side < 0.0;
  if (pose < 0.5) {               // andar
    legA = (left ? 1.0 : -1.0) * amp * sw;
    armA = (left ? -1.0 : 1.0) * amp * 0.85 * sw;
    lift = 0.03 * amp * (1.0 - cos(2.0 * ph));
    lean = 0.06 * amp;
  } else if (pose < 1.5) {        // parado
    armA = 0.05 * sin(ph * 0.5 + aSeed * 6.0);
    armX = left ? 0.08 : -0.08;
  } else if (pose < 2.5) {        // torcer (braços para cima, acenando)
    armX = (left ? 1.0 : -1.0) * (2.55 + 0.25 * sin(ph * 2.0 + (left ? 0.0 : 1.7)));
    lift = 0.06 * max(0.0, sin(ph * 2.0));
  } else if (pose < 3.5) {        // alongar
    armA = 3.0;
    armX = (left ? 1.0 : -1.0) * 0.15;
    lean = 0.25 * sin(ph * 0.6);
  } else if (pose < 4.5) {        // sentar
    legA = 1.45;
    lift = -0.44;
    armA = 0.5;
  } else if (pose < 5.5) {        // acenar (braço direito)
    armX = left ? 0.1 : -(2.7 + 0.35 * sin(ph * 3.0));
  } else if (pose < 6.5) {        // beber água
    armA = left ? 0.1 : 2.3;
  } else {                        // aplaudir
    armA = 1.25 + 0.14 * sin(ph * 6.0);
  }
  return vec4(legA, armA, armX, lean);
}
`;

const VERT_NORMAL = `
{
  float lf;
  vec4 A = poseAng(position.z, lf);
  if (aPart == 1.0 || aPart == 2.0) objectNormal = rotZ(objectNormal, vec3(0.0), A.x);
  if (aPart == 3.0 || aPart == 4.0) { objectNormal = rotZ(objectNormal, vec3(0.0), A.y); objectNormal = rotX(objectNormal, vec3(0.0), A.z); }
  if (aPart != 1.0 && aPart != 2.0) objectNormal = rotZ(objectNormal, vec3(0.0), -A.w);
}
`;

const VERT_POSE = `
{
  float lift;
  vec4 A = poseAng(position.z, lift);
  vec3 hip = vec3(0.0, 0.92, 0.0);
  vec3 sh = vec3(0.0, 1.42, sign(position.z) * 0.215);
  if (aPart == 1.0 || aPart == 2.0) transformed = rotZ(transformed, hip, A.x);
  if (aPart == 3.0 || aPart == 4.0) { transformed = rotZ(transformed, sh, A.y); transformed = rotX(transformed, sh, A.z); }
  // boné só para parte das pessoas
  if (aMat == 5.0 && h1(aSeed * 13.0) > 0.42) transformed = vec3(0.0, 1.6, 0.0);
  if (aPart != 1.0 && aPart != 2.0) transformed = rotZ(transformed, hip, -A.w);
  transformed.y += lift;
  float hs = 0.92 + 0.16 * h1(aSeed * 7.0);
  transformed *= vec3(1.0, hs, 1.0 + 0.12 * (h1(aSeed * 3.0) - 0.5));
}
`;

const VERT_COLOR = `
{
  float s = aSeed;
  vec3 skin[6]; skin[0] = vec3(0.96,0.80,0.69); skin[1] = vec3(0.89,0.69,0.55); skin[2] = vec3(0.78,0.57,0.42);
  skin[3] = vec3(0.62,0.43,0.30); skin[4] = vec3(0.45,0.30,0.21); skin[5] = vec3(0.32,0.21,0.15);
  vec3 hair[5]; hair[0] = vec3(0.08,0.06,0.05); hair[1] = vec3(0.22,0.14,0.08); hair[2] = vec3(0.45,0.32,0.18);
  hair[3] = vec3(0.72,0.6,0.4); hair[4] = vec3(0.6,0.6,0.6);
  vec3 pants[5]; pants[0] = vec3(0.1,0.12,0.18); pants[1] = vec3(0.06,0.06,0.07); pants[2] = vec3(0.3,0.32,0.36);
  pants[3] = vec3(0.55,0.48,0.36); pants[4] = vec3(0.16,0.25,0.42);
  vec3 shoe[4]; shoe[0] = vec3(0.92,0.92,0.9); shoe[1] = vec3(0.12,0.12,0.13); shoe[2] = vec3(0.85,0.3,0.25); shoe[3] = vec3(0.3,0.5,0.85);
  vec3 cap[3]; cap[0] = vec3(0.95,0.95,0.95); cap[1] = vec3(1.0,0.54,0.24); cap[2] = vec3(0.07,0.54,0.54);
  int si = int(floor(h1(s * 1.0) * 5.999));
  int hi = int(floor(h1(s * 2.0) * 4.999));
  int pi = int(floor(h1(s * 4.0) * 4.999));
  int fi = int(floor(h1(s * 5.0) * 3.999));
  int ci = int(floor(h1(s * 6.0) * 2.999));
  vec3 c = vec3(1.0);
  if (aMat == 1.0) c = skin[si];
  else if (aMat == 2.0) c = hair[hi];
  else if (aMat == 3.0) c = pants[pi];
  else if (aMat == 4.0) c = shoe[fi];
  else if (aMat == 5.0) c = cap[ci];
  // paletas em sRGB -> linear (aproximação); a camiseta já chega linear (THREE.Color)
  vPCol = aMat == 0.0 ? aShirt : c * c;
}
`;

function patchVertex(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\n' + VERT_PARS)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + VERT_NORMAL)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_POSE + VERT_COLOR);
}

export function makePeopleMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    patchVertex(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vPCol;');
  };
  m.customProgramCacheKey = () => 'pessoas-v2';
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_POSE);
  };
  d.customProgramCacheKey = () => 'pessoas-depth-v2';
  return { mat: m, depth: d };
}

class Lod {
  constructor(geo, mats, max, scene, shadow) {
    this.max = max;
    const g = geo.clone();
    this.seed = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    this.shirt = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    for (const a of [this.seed, this.shirt, this.anim]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSeed', this.seed);
    g.setAttribute('aShirt', this.shirt);
    g.setAttribute('aAnim', this.anim);
    this.mesh = new THREE.InstancedMesh(g, mats.mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.customDepthMaterial = mats.depth;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.n = 0;
    this.arr = this.mesh.instanceMatrix.array;
  }

  begin(origin) { this.n = 0; this.mesh.position.copy(origin); }

  push(x, y, z, ang, seed, r, g, b, ph, amp, pose, pp) {
    if (this.n >= this.max) return false;
    const i = this.n++;
    const c = Math.cos(ang), s = Math.sin(ang);
    const a = this.arr, o = i * 16;
    // rotação em Y por "ang" (eixo +X local -> direção do mapa) + translação
    a[o] = c; a[o + 1] = 0; a[o + 2] = -s; a[o + 3] = 0;
    a[o + 4] = 0; a[o + 5] = 1; a[o + 6] = 0; a[o + 7] = 0;
    a[o + 8] = s; a[o + 9] = 0; a[o + 10] = c; a[o + 11] = 0;
    a[o + 12] = x; a[o + 13] = z; a[o + 14] = y; a[o + 15] = 1;
    this.seed.array[i] = seed;
    this.shirt.array[i * 3] = r; this.shirt.array[i * 3 + 1] = g; this.shirt.array[i * 3 + 2] = b;
    const an = this.anim.array;
    an[i * 4] = ph; an[i * 4 + 1] = amp; an[i * 4 + 2] = pose; an[i * 4 + 3] = pp;
    return true;
  }

  end() {
    const n = this.n;
    this.mesh.count = n;
    const up = (attr, size) => { attr.clearUpdateRanges(); attr.addUpdateRange(0, Math.max(1, n * size)); attr.needsUpdate = true; };
    up(this.mesh.instanceMatrix, 16);
    up(this.seed, 1); up(this.shirt, 3); up(this.anim, 4);
  }
}

export class Multidao {
  constructor(scene, { maxNear = 2500, maxFar = 6000 } = {}) {
    const mats = makePeopleMaterial();
    this.mats = mats;
    this.near = new Lod(humanGeometry(true), mats, maxNear, scene, true);
    this.far = new Lod(humanGeometry(false), mats, maxFar, scene, false);
    this.origin = new THREE.Vector3();
    this.cam = new THREE.Vector3();
    this.nearDist = 160;
    this.farDist = 1600;
    this.count = 0;
  }

  begin(camera) {
    this.cam.copy(camera.position);
    this.origin.set(Math.round(this.cam.x / 50) * 50, 0, Math.round(this.cam.z / 50) * 50);
    this.near.begin(this.origin);
    this.far.begin(this.origin);
    this.count = 0;
  }

  // x, y no mapa local; z = altitude do chão; ang = direção (rad, anti-horário a partir do leste)
  add(x, y, z, ang, seed, color, ph = 0, amp = 0.5, pose = 0, pp = 0) {
    const dx = x - this.cam.x, dy = -y - this.cam.z, dz = z - this.cam.y;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > this.farDist * this.farDist) return;
    const lod = d2 < this.nearDist * this.nearDist ? this.near : this.far;
    if (lod.push(x - this.origin.x, -y - this.origin.z, z, ang, seed, color.r, color.g, color.b, ph, amp, pose, pp)) this.count++;
    else if (lod === this.near) this.far.push(x - this.origin.x, -y - this.origin.z, z, ang, seed, color.r, color.g, color.b, ph, amp, pose, pp);
  }

  end() { this.near.end(); this.far.end(); }

  setQuality(q) {
    this.nearDist = q.name === 'baixa' ? 90 : q.name === 'alta' ? 240 : 160;
    this.farDist = q.name === 'baixa' ? 900 : q.name === 'alta' ? 2200 : 1600;
    this.near.mesh.castShadow = q.name !== 'baixa';
  }
}

// cores das camisetas: oficial do evento (teal), voluntários (laranja), equipe de saúde (branco), público
export const CAMISETA = {
  oficial: new THREE.Color(0x138a8a), oficial2: new THREE.Color(0x1a9e9a), voluntario: new THREE.Color(0xff8a3d),
  saude: new THREE.Color(0xf2f2f2), jogador: new THREE.Color(0xffc93c), apresentador: new THREE.Color(0x7b4dd6),
};
const PUBLICO = [0xd94a4a, 0x3f6fd1, 0xf2f2f2, 0x2b2b2b, 0xe0b020, 0x6a3fb0, 0x3aa65a, 0xff7fa8].map((c) => new THREE.Color(c));
export function corPublico(seed) { return PUBLICO[Math.floor(seed * 7919) % PUBLICO.length]; }
