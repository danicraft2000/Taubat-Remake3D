// Estruturas do evento ao longo da rota: arcos infláveis (largada, chegada e portais das 6 paradas), palcos
// com telão (cerimônias), pódio, tendas de água / alimento saudável / medicação (instanciadas só perto da
// câmera), placas de km, grades e bandeirolas nos funis de largada e chegada, ônibus, linha da rota para a
// vista do alto e rótulos das paradas.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { bannerTexture, stripesTexture, tentSignTexture, kmAtlas, busTexture, busFrontTexture, Telao, canvas, texture, COR } from './texturas.js';

const strip = (g) => {
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  return g.index ? g.toNonIndexed() : g;
};
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r, h, x, y, z, s = 8) => new THREE.CylinderGeometry(r, r, h, s).translate(x, y + h / 2, z);
const merged = (list) => mergeGeometries(list.map(strip));
const grouped = (...sets) => mergeGeometries(sets.map((arr) => merged(arr)), true);

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export const TIPOS = ['agua', 'alimento', 'medicacao'];

export class Estruturas {
  constructor(cena, dados) {
    this.cena = cena;
    this.rota = dados.rota;
    this.rj = dados.rj;
    this.T = dados.terreno;
    this.mundo = cena.mundo;
    this.group = new THREE.Group();
    this.group.name = 'evento';
    cena.scene.add(this.group);
    this.nightMats = [];
    this.mat = {
      dark: new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.7, metalness: 0.2 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.45, metalness: 0.7 }),
      white: new THREE.MeshStandardMaterial({ color: 0xf2f3f4, roughness: 0.6 }),
      floor: new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.85 }),
      stripes: new THREE.MeshStandardMaterial({ map: stripesTexture(), roughness: 0.5 }),
      stripesTeal: new THREE.MeshStandardMaterial({ map: stripesTexture(COR.teal, '#ffffff'), roughness: 0.5 }),
    };
    this.mat.stripes.map.repeat.set(5, 1);
    this.mat.stripesTeal.map.repeat.set(5, 1);
    this.arenas = this.rj.arenas || {};
    this.buildArches();
    this.buildStages();
    this.buildKm();
    this.buildChutes();
    this.buildRibbon();
    this.buildLabels();
    this.tendas = new Tendas(this);
    this.onibus = new FrotaOnibus(this);
    cena.onNight((g) => this.setNight(g));
  }

  h(x, y) { return this.T.height(x, y); }

  place(obj, x, y, ang, dz = 0) {
    obj.position.set(x, this.h(x, y) + dz, -y);
    obj.rotation.y = ang;
    this.group.add(obj);
    return obj;
  }

  frame(s, lat = 0) {
    const p = this.rota.ponto(s, lat, {});
    const d = this.rota.direcao(s, 12, {});
    return { x: p.x, y: p.y, ang: Math.atan2(d.dy, d.dx), dx: d.dx, dy: d.dy };
  }

  bannerMat(title, sub, opts) {
    const map = bannerTexture(title, sub, opts);
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 });
    this.nightMats.push([m, 0.55]);
    return m;
  }

  setNight(g) {
    for (const [m, k] of this.nightMats) m.emissiveIntensity = g * k;
    const ex = this.cena.sky.exposure;
    for (const s of this.telas || []) s.mat.color.setScalar(Math.min(4, 0.9 / ex));
  }

  // ---------------------------------------------------------------- arcos e portais
  arch(span, front, back, { teal = false } = {}) {
    const R = span / 2, tube = 0.85;
    const g = new THREE.Group();
    const torus = new THREE.TorusGeometry(R, tube, 12, 56, Math.PI).rotateY(Math.PI / 2);
    const a = new THREE.Mesh(torus, teal ? this.mat.stripesTeal : this.mat.stripes);
    a.castShadow = true;
    g.add(a);
    for (const z of [-R, R]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 1.7), this.mat.dark);
      b.position.set(0, 0.25, z);
      g.add(b);
    }
    const bw = Math.min(Math.max(R * 1.35, 6.5), 14), bh = bw * (192 / 1024);
    const y = R + tube + bh / 2 - 0.35;
    const mk = (mat, rot, x) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh).rotateY(rot), mat);
      p.position.set(x, y, 0);
      g.add(p);
    };
    mk(front, -Math.PI / 2, -0.06);
    mk(back, Math.PI / 2, 0.06);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.1, bh + 0.12, bw + 0.12), this.mat.dark);
    frame.position.set(0, y, 0);
    g.add(frame);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  buildArches() {
    const L = this.rota.L;
    const mkAt = (s, front, back, opts) => {
      const f = this.frame(s);
      const span = this.rota.largura(s) + 3.5;
      const a = this.arch(span, front, back, opts);
      this.place(a, f.x, f.y, f.ang);
      this.mundo.excluir(f.x, f.y, span / 2 + 3);
      return a;
    };
    this.arcoLargada = mkAt(25, this.bannerMat('LARGADA', 'Jardim Gurilândia · Taubaté'), this.bannerMat('BOA CAMINHADA!', 'próxima parada: Taubaté Shopping · km 7,4'));
    this.arcoChegada = mkAt(L - 25, this.bannerMat('CHEGADA', 'Center Vale Shopping · São José dos Campos', { bg: COR.laranjaEsc, accent: COR.teal }),
      this.bannerMat('CHEGADA', 'parabéns, caminhante!', { bg: COR.laranjaEsc, accent: COR.teal }));
    this.portais = [];
    const paradas = this.rota.paradas.filter((p) => p.tipo === 'parada');
    paradas.forEach((p, i) => {
      const km = p.km.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const t = `PARADA ${i + 1} · ${p.curto.toUpperCase()}`;
      const sub = `km ${km} · água · frutas · apoio · carimbo do passaporte`;
      this.portais.push(mkAt(p.s, this.bannerMat(t, sub), this.bannerMat(t, `km ${km} · boa caminhada!`), { teal: true }));
    });
  }

  // ---------------------------------------------------------------- palcos, telões e pódio
  stage(telao, { podio = false, titulo = 'CAMINHADA CENTER VALE', sub = '' } = {}) {
    const g = new THREE.Group();
    const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
    add(box(9, 1.3, 16, 0, 0.65, 0), this.mat.floor);
    for (const [x, z] of [[4.2, -7.8], [4.2, 7.8], [-4.2, -7.8], [-4.2, 7.8]]) add(box(0.32, 8.2, 0.32, x, 5.4, z), this.mat.metal);
    add(box(9.6, 0.4, 16.6, 0, 9.5, 0), this.mat.metal);
    add(box(9.2, 0.12, 16.2, 0, 9.76, 0), this.mat.dark);
    add(box(0.4, 7.6, 15.4, -4.5, 5.1, 0), this.mat.dark);
    // telão de LED 12 x 6,75 m, de frente para a plateia (+X local)
    const tmat = new THREE.MeshBasicMaterial({ map: telao.tex });
    const tela = add(new THREE.PlaneGeometry(12, 6.75).rotateY(Math.PI / 2), tmat, false);
    tela.position.set(-4.25, 5.55, 0);
    (this.telas ||= []).push({ mat: tmat });
    // faixa na frente do palco
    const fmat = this.bannerMat(titulo, sub);
    const faixa = add(new THREE.PlaneGeometry(14, 14 * (192 / 1024)).rotateY(Math.PI / 2), fmat, false);
    faixa.position.set(4.52, 0.65, 0);
    faixa.scale.set(1, 1.3 / (14 * (192 / 1024)), 1);
    // caixas de som e escada
    for (const z of [-9.2, 9.2]) add(box(1.1, 3.2, 1.1, 5.0, 1.6, z), this.mat.dark);
    for (let k = 0; k < 4; k++) add(box(0.9, 0.32 * (k + 1), 1.6, -1.5 + k * 0.9 - 2.5, 0.16 * (k + 1), 8.9), this.mat.metal);
    if (podio) {
      const pm = new THREE.MeshStandardMaterial({ map: podiumTexture(), roughness: 0.6 });
      // 1º no centro; 2º à esquerda e 3º à direita de quem olha da plateia (esquerda da plateia = +Z)
      const blocos = [[0, 1.1, 0], [2.3, 0.8, 1], [-2.3, 0.55, 2]];
      this.podioTopos = [];
      for (const [z, h, i] of blocos) {
        const geo = new THREE.BoxGeometry(1.8, h, 1.8);
        const uv = geo.attributes.uv;
        // face +X (frente) recebe o número; as outras usam a faixa lisa
        for (let v = 0; v < uv.count; v++) {
          const face = Math.floor(v / 4);
          const u0 = face === 0 ? i / 3 : 0.995, u1 = face === 0 ? (i + 1) / 3 : 1;
          uv.setXY(v, u0 + (u1 - u0) * uv.getX(v), uv.getY(v));
        }
        const m = add(geo, pm);
        m.position.set(2.6, 1.3 + h / 2, z);
        this.podioTopos.push(new THREE.Vector3(2.6, 1.3 + h, z));
      }
    }
    return g;
  }

  buildStages() {
    this.telaoLargada = new Telao();
    this.telaoChegada = new Telao();
    this.telaoChegada.show({ titulo: 'Bem-vindos à chegada!', linha: 'Center Vale Shopping · São José dos Campos' });
    const put = (ar, telao, opts) => {
      if (!ar) return null;
      const ang = Math.atan2(-ar.uy, -ar.ux); // palco de frente para a rota
      const st = this.stage(telao, opts);
      this.place(st, ar.palco.x, ar.palco.y, ang, -0.1);
      // exclusões: palco e área da plateia
      for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
        this.mundo.excluir(ar.x + ar.ux * a * ar.d / 2 - ar.uy * b * ar.w / 2, ar.y + ar.uy * a * ar.d / 2 + ar.ux * b * ar.w / 2, 9);
      }
      this.mundo.excluir(ar.palco.x, ar.palco.y, 11);
      return st;
    };
    this.palcoLargada = put(this.arenas.largada, this.telaoLargada, { sub: 'cerimônia de abertura · largada' });
    this.palcoChegada = put(this.arenas.chegada, this.telaoChegada, { podio: true, sub: 'chegada · cerimônia de encerramento' });
  }

  // posição do mundo de um ponto local do palco (pódio)
  stageWorld(stage, v) {
    stage.updateMatrixWorld(true);
    return v.clone().applyMatrix4(stage.matrixWorld);
  }

  // ---------------------------------------------------------------- placas de km
  buildKm() {
    const L = this.rota.L;
    const maxKm = Math.floor(L / 1000);
    const atlas = kmAtlas(maxKm);
    const signs = [], posts = [];
    const sw = 0.95, sh = 0.48;
    for (let k = 1; k <= maxKm; k++) {
      const s = k * 1000;
      const lat = this.rota.largura(s) / 2 + 0.9;
      const f = this.frame(s, lat);
      const z0 = this.h(f.x, f.y);
      const ang = f.ang;
      const m4 = new THREE.Matrix4().makeRotationY(ang).setPosition(f.x, z0, -f.y);
      posts.push(cyl(0.05, 2.3, 0, 0, 0, 6).applyMatrix4(m4));
      const cx = (k % atlas.cols) / atlas.cols, cy = 1 - (Math.floor(k / atlas.cols) + 1) / atlas.rows;
      for (const rot of [-Math.PI / 2, Math.PI / 2]) {
        const p = new THREE.PlaneGeometry(sw, sh).rotateY(rot).translate(rot < 0 ? -0.03 : 0.03, 2.25, 0);
        const uv = p.attributes.uv;
        for (let v = 0; v < uv.count; v++) uv.setXY(v, cx + uv.getX(v) / atlas.cols, cy + uv.getY(v) / atlas.rows);
        signs.push(p.applyMatrix4(m4));
      }
      this.mundo.excluir(f.x, f.y, 1.2);
    }
    const mesh = (geos, mat) => {
      const g = mergeGeometries(geos);
      // vértices relativos a um centro (precisão) e malha posicionada nele
      g.computeBoundingBox();
      const c = g.boundingBox.getCenter(new THREE.Vector3());
      g.translate(-c.x, -c.y, -c.z);
      const m = new THREE.Mesh(g, mat);
      m.position.copy(c);
      m.castShadow = true;
      this.group.add(m);
      return m;
    };
    const smat = new THREE.MeshStandardMaterial({ map: atlas.tex, roughness: 0.6, emissiveMap: atlas.tex, emissive: 0xffffff, emissiveIntensity: 0 });
    this.nightMats.push([smat, 0.35]);
    // agrupa por trechos de ~10 km (descarte por frustum)
    for (let a = 0; a < posts.length; a += 10) {
      mesh(signs.slice(a * 2, (a + 10) * 2), smat);
      mesh(posts.slice(a, a + 10), this.mat.metal);
    }
  }

  // ---------------------------------------------------------------- grades e bandeirolas nos funis
  buildChutes() {
    const L = this.rota.L;
    const fence = grouped(
      [cyl(0.03, 1.1, -1.1, 0, 0, 6), cyl(0.03, 1.1, 1.1, 0, 0, 6), box(2.2, 0.05, 0.05, 0, 1.08, 0), box(2.2, 0.05, 0.05, 0, 0.25, 0),
        ...Array.from({ length: 10 }, (_, k) => box(0.02, 0.8, 0.02, -0.95 + k * 0.21, 0.66, 0))],
      [box(0.5, 0.06, 0.6, -1.1, 0.03, 0), box(0.5, 0.06, 0.6, 1.1, 0.03, 0)],
    );
    const spans = [[-5, 160], [L - 230, L - 6]];
    const mats = [];
    for (const [s0, s1] of spans) {
      for (let s = Math.max(1, s0); s < s1; s += 2.3) {
        const w = this.rota.largura(s);
        for (const side of [-1, 1]) {
          const f = this.frame(s, side * (w / 2 + 0.4));
          mats.push([f.x, f.y, f.ang]);
        }
      }
    }
    const o = new THREE.Vector3(this.rota.x[0], 0, -this.rota.y[0]);
    const oEnd = new THREE.Vector3(this.rota.x[this.rota.n - 1], 0, -this.rota.y[this.rota.n - 1]);
    const mk = (list, origin) => {
      const im = new THREE.InstancedMesh(fence, [this.mat.metal, this.mat.dark], list.length);
      im.position.copy(origin);
      const m4 = new THREE.Matrix4();
      list.forEach(([x, y, ang], i) => {
        m4.makeRotationY(ang).setPosition(x - origin.x, this.h(x, y), -y - origin.z);
        im.setMatrixAt(i, m4);
      });
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
    };
    const near = mats.filter(([x, y]) => Math.hypot(x - o.x, -y - o.z) < 2000);
    mk(near, o);
    mk(mats.filter((m) => !near.includes(m)), oEnd);
    // bandeirolas: cordões atravessando a rua a cada 12 m, com triângulos coloridos
    const cores = [0xff8a3d, 0x138a8a, 0xffc93c, 0x2f7fd6, 0xe84a5f, 0x2f9e55, 0xffffff].map((c) => new THREE.Color(c));
    const R = rng(7);
    const build = (s0, s1, origin) => {
      const pos = [], col = [];
      for (let s = s0; s < s1; s += 12) {
        const w = this.rota.largura(s) + 1.2;
        const a = this.frame(s, -w / 2), b = this.frame(s, w / 2);
        const za = this.h(a.x, a.y) + 5.4, zb = this.h(b.x, b.y) + 5.4;
        const n = Math.max(6, Math.round(w / 0.55));
        for (let k = 0; k < n; k++) {
          const t0 = k / n, t1 = (k + 0.7) / n;
          const P = (t) => {
            const sag = 0.9 * 4 * t * (1 - t);
            return [a.x + (b.x - a.x) * t - origin.x, za + (zb - za) * t - sag, -(a.y + (b.y - a.y) * t) - origin.z];
          };
          const p0 = P(t0), p1 = P(t1), pm = P((t0 + t1) / 2);
          pm[1] -= 0.42;
          pos.push(...p0, ...p1, ...pm);
          const c = cores[Math.floor(R() * cores.length)];
          for (let v = 0; v < 3; v++) col.push(c.r, c.g, c.b);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 }));
      m.position.copy(origin);
      this.group.add(m);
    };
    build(6, 150, o);
    build(L - 220, L - 8, oEnd);
  }

  // ---------------------------------------------------------------- linha da rota (vista do alto)
  buildRibbon() {
    const r = this.rota;
    const pts = [];
    const o = new THREE.Vector3(r.x[0], 0, -r.y[0]);
    for (let i = 0; i < r.n; i++) pts.push(r.x[i] - o.x, r.alt[i] + 6, -r.y[i] - o.z);
    const geo = new LineGeometry();
    geo.setPositions(pts);
    this.ribbonMat = new LineMaterial({ color: 0xff8a3d, linewidth: 4, worldUnits: false, transparent: true, opacity: 0, depthWrite: false });
    const line = new Line2(geo, this.ribbonMat);
    line.position.copy(o);
    line.computeLineDistances();
    line.renderOrder = 2;
    line.frustumCulled = false;
    this.ribbon = line;
    this.group.add(line);
  }

  // ---------------------------------------------------------------- rótulos HTML das paradas
  buildLabels() {
    this.labels = [];
    for (const p of this.rota.paradas) {
      const el = document.createElement('div');
      el.className = `rot-parada ${p.tipo}`;
      const km = p.km.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      el.innerHTML = '<span class="pino"></span><span class="txt"><b></b><small></small></span>';
      el.querySelector('b').textContent = p.tipo === 'largada' ? 'Largada · Jardim Gurilândia' : p.tipo === 'chegada' ? 'Chegada · Center Vale' : p.curto;
      el.querySelector('small').textContent = `km ${km}`;
      const o = new CSS2DObject(el);
      o.center.set(0.5, 1);
      o.position.set(p.x, (p.alt || this.h(p.x, p.y)) + 14, -p.y);
      o.userData = { p, el };
      this.cena.labelScene.add(o);
      this.labels.push(o);
    }
  }

  // ---------------------------------------------------------------- ciclo
  update(dt, now) {
    const cam = this.cena.camera;
    const g = this.h(cam.position.x, -cam.position.z);
    const hag = cam.position.y - g;
    const k = Math.min(1, Math.max(0, (hag - 220) / 500));
    this.ribbonMat.opacity = 0.9 * k;
    this.ribbon.visible = k > 0.01;
    const w = this.cena.renderer.domElement.clientWidth, h = this.cena.renderer.domElement.clientHeight;
    this.ribbonMat.resolution.set(w, h);
    this.ribbonMat.linewidth = 2.5 + 3 * k;
    for (const o of this.labels) {
      const d = o.position.distanceTo(cam.position);
      o.visible = this.showLabels !== false && (hag > 160 ? d < 90000 : d < 1200);
      o.userData.el.classList.toggle('longe', d > 20000);
    }
    this.tendas.update(cam);
    this.onibus.update();
  }
}

function podiumTexture() {
  const c = canvas(768, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#f4f6f8';
  g.fillRect(0, 0, 768, 256);
  const cores = [COR.amarelo, '#cfd8e0', '#e59a5c'];
  for (let i = 0; i < 3; i++) {
    g.fillStyle = cores[i];
    g.fillRect(i * 256 + 8, 8, 240, 240);
    g.fillStyle = COR.tinta;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 150px system-ui, sans-serif';
    g.fillText(String(i + 1), i * 256 + 128, 140);
  }
  g.fillStyle = COR.teal;
  g.fillRect(764, 0, 4, 256);
  return texture(c);
}

// ------------------------------------------------------------------ tendas (instanciadas perto da câmera)
export class Tendas {
  constructor(est) {
    this.est = est;
    this.rota = est.rota;
    this.items = [];
    this.near = [];
    this.raio = 2600;
    this.origin = new THREE.Vector3();
    this.lastC = null;
    const m = est.mat;
    const canopyM = [0x2f7fd6, 0x2f9e55, 0xf4f5f6].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, side: THREE.DoubleSide }));
    const cloth = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.8 });
    // tenda 3 x 3 m: cobertura em pirâmide + saia, 4 pés, mesa com toalha na frente (+X)
    const roof = new THREE.ConeGeometry(2.12, 0.85, 4, 1, true).rotateY(Math.PI / 4).translate(0, 2.65, 0);
    const valance = [box(3, 0.28, 0.03, 0, 2.08, 1.5), box(3, 0.28, 0.03, 0, 2.08, -1.5), box(0.03, 0.28, 3, 1.5, 2.08, 0), box(0.03, 0.28, 3, -1.5, 2.08, 0)];
    const legs = [[1.45, 1.45], [1.45, -1.45], [-1.45, 1.45], [-1.45, -1.45]].map(([x, z]) => box(0.05, 2.22, 0.05, x, 1.11, z));
    const table = [box(0.75, 0.04, 2.2, 0.95, 0.76, 0), box(0.02, 0.5, 2.2, 1.33, 0.52, 0)];
    this.bodyGeo = grouped([roof, ...valance], legs, table);
    this.bodyMats = canopyM.map((c) => [c, m.metal, cloth]);
    // itens sobre a mesa
    const bottles = [];
    for (let k = 0; k < 14; k++) bottles.push(cyl(0.035, 0.22, 0.75 + (k % 2) * 0.15, 0.78, -0.95 + Math.floor(k / 2) * 0.28, 6));
    const fruit = [];
    const R = rng(3);
    for (let k = 0; k < 16; k++) fruit.push(new THREE.SphereGeometry(0.06, 6, 4).translate(0.7 + R() * 0.4, 0.84, -0.9 + R() * 1.8));
    const kits = [box(0.3, 0.16, 0.4, 0.9, 0.86, -0.6), box(0.3, 0.16, 0.4, 0.9, 0.86, 0.3), box(0.22, 0.3, 0.22, 0.85, 0.93, 0.85)];
    this.itemGeos = [merged(bottles), merged(fruit), merged(kits)];
    this.itemMats = [
      new THREE.MeshStandardMaterial({ color: 0x6fb3ff, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0xffa03a, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
    ];
    // placa na frente da saia (0,95 x 0,3 m) dos dois lados
    const sign = [new THREE.PlaneGeometry(1.6, 0.5).rotateY(Math.PI / 2).translate(1.53, 2.08, 0),
      new THREE.PlaneGeometry(1.6, 0.5).rotateY(-Math.PI / 2).translate(-1.53, 2.08, 0)];
    this.signGeo = merged(sign);
    this.signMats = [0, 1, 2].map((k) => { const t = tentSignTexture(k); const mm = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0 }); est.nightMats.push([mm, 0.4]); return mm; });
    this.meshes = [];
    this.max = 160;
    for (let k = 0; k < 3; k++) {
      const parts = [
        new THREE.InstancedMesh(this.bodyGeo, this.bodyMats[k], this.max),
        new THREE.InstancedMesh(this.itemGeos[k], this.itemMats[k], this.max),
        new THREE.InstancedMesh(this.signGeo, this.signMats[k], this.max),
      ];
      for (const p of parts) {
        p.count = 0;
        p.castShadow = true;
        p.receiveShadow = true;
        p.frustumCulled = false;
        est.group.add(p);
      }
      this.meshes.push(parts);
    }
  }

  // distribui as tendas ao longo da rota (contagens do Painel do Dono)
  setCounts({ agua = 200, alimento = 185, medicacao = 140 } = {}) {
    const L = this.rota.L, s0 = 180, s1 = L - 200;
    const fase = [0.5, 0.17, 0.83];
    const counts = [agua, alimento, medicacao];
    const items = [];
    counts.forEach((n, k) => {
      for (let i = 0; i < n; i++) {
        let s = s0 + ((i + fase[k]) / n) * (s1 - s0);
        // as paradas concentram um de cada tipo junto ao portal
        const lat = this.rota.lateralTenda(s);
        const p = this.rota.ponto(s, lat, {});
        const d = this.rota.direcao(s, 10, {});
        items.push({ kind: k, s, x: p.x, y: p.y, ang: Math.atan2(d.dy, d.dx) + Math.PI / 2, id: items.length });
      }
    });
    // em cada parada: água, alimento e medicação lado a lado, logo depois do portal
    for (const pa of this.rota.paradas.filter((q) => q.tipo === 'parada')) {
      [0, 1, 2].forEach((k) => {
        const s = pa.s + 22 + k * 5;
        const lat = this.rota.lateralTenda(s);
        const p = this.rota.ponto(s, lat, {});
        const d = this.rota.direcao(s, 10, {});
        items.push({ kind: k, s, x: p.x, y: p.y, ang: Math.atan2(d.dy, d.dx) + Math.PI / 2, id: items.length, parada: pa.id });
      });
    }
    items.sort((a, b) => a.s - b.s);
    this.items = items;
    this.byKind = [0, 1, 2].map((k) => items.filter((it) => it.kind === k).map((it) => it.s));
    for (const it of items) this.est.mundo.excluir(it.x, it.y, 2.6);
    this.lastC = null;
  }

  // tenda mais próxima à frente/atrás de s (para o caminhante e a simulação)
  proxima(kind, s, dir = 1) {
    const arr = this.byKind?.[kind] || [];
    let a = 0, b = arr.length;
    while (a < b) { const m = (a + b) >> 1; if (arr[m] < s) a = m + 1; else b = m; }
    return dir > 0 ? arr[a] : arr[a - 1];
  }

  update(cam) {
    const cx = cam.position.x, cy = -cam.position.z;
    if (this.lastC && Math.hypot(cx - this.lastC[0], cy - this.lastC[1]) < 120) return;
    this.lastC = [cx, cy];
    this.origin.set(Math.round(cx / 100) * 100, 0, Math.round(cam.position.z / 100) * 100);
    const near = this.items.filter((it) => Math.hypot(it.x - cx, it.y - cy) < this.raio).slice(0, this.max * 3);
    this.near = near;
    const m4 = new THREE.Matrix4();
    const n = [0, 0, 0];
    for (const it of near) {
      const k = it.kind;
      if (n[k] >= this.max) continue;
      m4.makeRotationY(it.ang).setPosition(it.x - this.origin.x, this.est.h(it.x, it.y) - 0.02, -it.y - this.origin.z);
      for (const p of this.meshes[k]) p.setMatrixAt(n[k], m4);
      n[k]++;
    }
    for (let k = 0; k < 3; k++) {
      for (const p of this.meshes[k]) {
        p.position.copy(this.origin);
        p.count = n[k];
        p.instanceMatrix.needsUpdate = true;
      }
    }
  }
}

// ------------------------------------------------------------------ ônibus (apoio e volta para Taubaté)
export class FrotaOnibus {
  constructor(est) {
    this.est = est;
    this.max = 48;
    const sides = [new THREE.PlaneGeometry(12, 2.6).translate(0, 1.75, 1.28), new THREE.PlaneGeometry(12, 2.6).rotateY(Math.PI).translate(0, 1.75, -1.28)];
    const front = [new THREE.PlaneGeometry(2.56, 2.6).rotateY(Math.PI / 2).translate(6, 1.75, 0)];
    const white = [new THREE.PlaneGeometry(2.56, 2.6).rotateY(-Math.PI / 2).translate(-6, 1.75, 0), new THREE.PlaneGeometry(12, 2.56).rotateX(-Math.PI / 2).translate(0, 3.05, 0), box(11.6, 0.3, 2.4, 0, 0.6, 0)];
    const wheels = [[4, 1.15], [4, -1.15], [-3.6, 1.15], [-3.6, -1.15]].map(([x, z]) => new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14).rotateX(Math.PI / 2).translate(x, 0.5, z));
    const geo = grouped(sides, front, white, wheels);
    const whiteM = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.4, metalness: 0.2 });
    const wheelM = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.9 });
    this.meshes = ['apoio', 'volta'].map((kind) => {
      const im = new THREE.InstancedMesh(geo, [
        new THREE.MeshStandardMaterial({ map: busTexture(kind), roughness: 0.35, metalness: 0.15 }),
        new THREE.MeshStandardMaterial({ map: busFrontTexture(kind), roughness: 0.3 }),
        whiteM, wheelM,
      ], this.max);
      im.count = 0;
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      est.group.add(im);
      return im;
    });
    this.list = [];
    this.origin = new THREE.Vector3();
  }

  // lista de {kind: 'apoio'|'volta', x, y, ang, z?}
  set(list) { this.list = list; }

  update() {
    const cam = this.est.cena.camera;
    this.origin.set(Math.round(cam.position.x / 100) * 100, 0, Math.round(cam.position.z / 100) * 100);
    const n = [0, 0];
    const m4 = new THREE.Matrix4();
    for (const b of this.list) {
      const k = b.kind === 'apoio' ? 0 : 1;
      if (n[k] >= this.max) continue;
      const z = b.z ?? this.est.h(b.x, b.y);
      m4.makeRotationY(b.ang).setPosition(b.x - this.origin.x, z, -b.y - this.origin.z);
      this.meshes[k].setMatrixAt(n[k]++, m4);
    }
    this.meshes.forEach((im, k) => { im.position.copy(this.origin); im.count = n[k]; im.instanceMatrix.needsUpdate = true; });
  }
}
