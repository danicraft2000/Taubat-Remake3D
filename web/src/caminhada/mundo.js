// Mundo 3D da caminhada: relevo regional (serras no horizonte, colorido pela cobertura do solo), tiles de
// 500 m ao longo dos 50 km da rota com terreno em três níveis de detalhe, chão pintado (alta resolução perto,
// baixa até ~9 km), prédios gerados no worker, árvores e mobiliário urbano. Cada tile fica num grupo
// posicionado na sua origem e os vértices são relativos a ela: precisão de float32 mesmo a 35 km da origem.
import * as THREE from 'three';
import { meshFromArrays } from '../three/buildings.js';
import { buildTileBuildingArrays } from '../three/buildingsCore.js';
import { buildTileTrees } from '../three/vegetation.js';
import { buildTileProps } from '../three/props.js';
import { paintTile, paintNight } from '../three/groundPainter.js';
import { makeTerrainMaterial } from '../three/terrainMaterial.js';
import { FaixaRota } from './faixa.js';

const SKIRT = 22;        // saia vertical das bordas dos tiles (esconde frestas entre níveis de detalhe)
const LOW_DIST = 9000;   // chão pintado em baixa resolução (128 px) até esta distância
const DATA_DIST = 9500;  // pacotes de dados carregados até aqui
// cores da cobertura do solo regional (sRGB): sem dado, floresta, arbustos/pasto, campo, lavoura, urbano,
// solo exposto, várzea
const COB = [0x6e7a47, 0x3b5529, 0x77834a, 0x84934f, 0x8f8f58, 0x857a6e, 0x9a8466, 0x5d7150].map((c) => new THREE.Color(c));

function hash2(i, j) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class MundoCorredor {
  constructor({ scene, dados, cobertura, kits, materials, quality, renderer }) {
    Object.assign(this, { scene, kits, materials, quality });
    this.rj = dados.rj;
    this.terreno = dados.terreno;
    this.man = dados.man;
    this.rota = dados.rota;
    this.cob = cobertura ? new Uint8Array(cobertura) : null;
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.root = new THREE.Group();
    this.root.name = 'corredor';
    scene.add(this.root);
    this.faixa = new FaixaRota(this.root, this.rota, this.terreno); // linha azul do percurso perto da câmera
    this.exclusoes = [];
    this.jobs = new Map();
    this.inflight = 0;
    this.seq = 0;
    this.mainTasks = [];
    this.lastTick = -1e9;
    this.cam = { x: 0, y: 0, h: 100 };
    this.stats = { buildings: 0, trees: 0, lamps: 0 };
    const T = this.terreno;
    this.T = T.tam;
    // tiles e pacotes
    this.tiles = [];
    this.byKey = new Map();
    this.packs = this.rj.tiles.pacotes.map((p) => ({ ...p, status: 'none', tiles: [], d: Infinity }));
    this.rj.tiles.lista.forEach(([i, j, pk], k) => {
      const t = { key: `${i}_${j}`, i, j, k, ox: T.x0 + i * T.tam, oy: T.y0 + j * T.tam, pack: pk, d: Infinity,
        data: null, step: 0, group: new THREE.Group() };
      t.group.position.set(t.ox, 0, -t.oy);
      t.group.name = `tile_${t.key}`;
      this.root.add(t.group);
      this.tiles.push(t);
      this.byKey.set(t.key, t);
      this.packs[pk].tiles.push(t);
    });
    this.bareMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 });
    this.regional = this.makeRegional();
    this.root.add(this.regional);
    this.root.add(this.makeOuterRing());
    this.startWorker();
  }

  // ------------------------------------------------------------------ worker
  startWorker() {
    const fail = (why) => {
      console.warn('worker do corredor indisponível; geração na thread principal', why);
      if (this.worker) this.worker.terminate();
      this.worker = null;
      this.offscreen = false;
      for (const j of this.jobs.values()) j.reject('worker');
      this.jobs.clear();
      this.inflight = 0;
    };
    try {
      this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    } catch (e) {
      this.worker = null;
      this.ready = Promise.resolve();
      return;
    }
    this.worker.onerror = (e) => fail(e.message || e);
    this.worker.onmessage = (e) => {
      const j = this.jobs.get(e.data.id);
      if (!j) return;
      this.jobs.delete(e.data.id);
      this.inflight--;
      if (e.data.error) { console.warn('worker:', e.data.error); j.reject(e.data.error); } else j.resolve(e.data);
    };
    const man = { chao: this.man.chao, classes_via: this.man.classes_via };
    this.ready = this.call({ type: 'init', terreno: this.terreno.data(), man })
      .then((r) => { this.offscreen = r.offscreen; })
      .catch((e) => fail(e));
  }

  call(msg, transfer) {
    const id = ++this.seq;
    msg.id = id;
    this.inflight++;
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject });
      this.worker.postMessage(msg, transfer || []);
    });
  }

  setQuality(q) {
    const changed = q.groundTexPx !== this.quality.groundTexPx;
    this.quality = q;
    if (changed) for (const t of this.tiles) this.dropGround(t, 'hi');
    this.lastTick = -1e9;
  }

  // ------------------------------------------------------------------ exclusões (estruturas do evento)
  excluir(x, y, r) { this.exclusoes.push([x, y, r]); }

  excluirRet(x0, y0, x1, y1) { this.exclusoes.push([x0, y0, x1, y1, 'ret']); }

  excluded(x, y) {
    for (const e of this.exclusoes) {
      if (e.length === 3) { if ((x - e[0]) ** 2 + (y - e[1]) ** 2 < e[2] * e[2]) return true; }
      else if (x > e[0] && x < e[2] && y > e[1] && y < e[3]) return true;
    }
    return false;
  }

  height(x, y) { return this.terreno.height(x, y); }

  // ------------------------------------------------------------------ relevo regional
  // Grade de 250 m (78 x 90 km). Onde há tiles do corredor as células são recortadas; perto deles os vértices
  // descem abaixo do mínimo do relevo fino ao redor (o regional nunca fura o terreno dos tiles).
  makeRegional() {
    const T = this.terreno;
    const w = T.rw, h = T.rh, r = T.rres;
    const pos = new Float32Array(w * h * 3), col = new Float32Array(w * h * 3);
    const tileAt = (x, y) => T.tileIndex(Math.floor((x - T.x0) / T.tam), Math.floor((y - T.y0) / T.tam));
    const nearTiles = (x, y, m) => {
      const i0 = Math.floor((x - m - T.x0) / T.tam), i1 = Math.floor((x + m - T.x0) / T.tam);
      const j0 = Math.floor((y - m - T.y0) / T.tam), j1 = Math.floor((y + m - T.y0) / T.tam);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (T.tileIndex(i, j) >= 0) return true;
      return false;
    };
    const inside = new Uint8Array(w * h);
    const c = new THREE.Color();
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        const x = T.rx0 + i * r, y = T.ry0 + j * r;
        let z = T.reg[k] - 2.5;
        if (tileAt(x, y) >= 0) inside[k] = 1;
        if (nearTiles(x, y, r)) {
          // mínimo do relevo fino nas 4 células em volta (amostras de 25 m onde há tile)
          let mn = Infinity;
          for (let b = -10; b <= 10; b++) {
            for (let a = -10; a <= 10; a++) {
              const px = x + a * 25, py = y + b * 25;
              if (tileAt(px, py) >= 0) mn = Math.min(mn, T.height(px, py));
            }
          }
          if (mn < Infinity) z = Math.min(z, mn - 3);
        }
        pos[k * 3] = x; pos[k * 3 + 1] = z; pos[k * 3 + 2] = -y;
        const cls = this.cob ? this.cob[k] : 0;
        c.copy(COB[cls] || COB[0]);
        // serras: mata mais escura e azulada no alto; variação suave para quebrar a repetição
        const alt = T.reg[k];
        const tAlt = Math.min(1, Math.max(0, (alt - 750) / 900));
        c.lerp(COB[1], tAlt * 0.55);
        const v = 0.95 + 0.1 * hash2(i >> 1, j >> 1);
        col[k * 3] = c.r * v; col[k * 3 + 1] = c.g * v; col[k * 3 + 2] = c.b * v;
      }
    }
    // suaviza as manchas de cobertura (a grade de 250 m deixaria bordas em degrau)
    for (let pass = 0; pass < 2; pass++) {
      const src = col.slice();
      for (let j = 1; j < h - 1; j++) {
        for (let i = 1; i < w - 1; i++) {
          const k = j * w + i;
          for (let ch = 0; ch < 3; ch++) {
            col[k * 3 + ch] = (src[k * 3 + ch] * 4 + src[(k - 1) * 3 + ch] + src[(k + 1) * 3 + ch] + src[(k - w) * 3 + ch] + src[(k + w) * 3 + ch]) / 8;
          }
        }
      }
    }
    const idx = [];
    for (let j = 0; j < h - 1; j++) {
      for (let i = 0; i < w - 1; i++) {
        const p = j * w + i, q = p + 1, rr = p + w, s = rr + 1;
        if (inside[p] && inside[q] && inside[rr] && inside[s]) continue;
        idx.push(p, q, s, p, s, rr);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
    mesh.name = 'relevo_regional';
    mesh.receiveShadow = true;
    return mesh;
  }

  // planície além da grade regional (até ~150 km): evita a borda visível nas vistas do alto
  makeOuterRing() {
    const T = this.terreno;
    const x0 = T.rx0, y0 = T.ry0, x1 = T.rx0 + (T.rw - 1) * T.rres, y1 = T.ry0 + (T.rh - 1) * T.rres;
    const R = 150000, N = 24;
    const xs = [x0 - R, ...Array.from({ length: N + 1 }, (_, k) => x0 + ((x1 - x0) * k) / N), x1 + R];
    const ys = [y0 - R, ...Array.from({ length: N + 1 }, (_, k) => y0 + ((y1 - y0) * k) / N), y1 + R];
    const nx = xs.length, ny = ys.length;
    const pos = new Float32Array(nx * ny * 3), col = new Float32Array(nx * ny * 3);
    const c = new THREE.Color();
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const x = xs[i], y = ys[j];
        const cx = Math.min(Math.max(x, x0), x1), cy = Math.min(Math.max(y, y0), y1);
        const inner = i > 0 && i < nx - 1 && j > 0 && j < ny - 1;
        // borda interna encaixa na grade regional (um pouco abaixo); a externa desce para a média da borda
        const z = inner ? T.regional(cx, cy) - 4 : 600;
        pos[k * 3] = x; pos[k * 3 + 1] = z; pos[k * 3 + 2] = -y;
        this.cobColor(cx, cy, c);
        if (!inner) c.lerp(COB[2], 0.6);
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      }
    }
    const idx = [];
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        if (i > 0 && i < nx - 2 && j > 0 && j < ny - 2) continue; // miolo: coberto pela grade regional
        const p = j * nx + i, q = p + 1, r = p + nx, s = r + 1;
        idx.push(p, q, s, p, s, r);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.regional.material);
    mesh.name = 'planicie_externa';
    return mesh;
  }

  // cor da cobertura do solo (bilinear na grade regional) para tiles ainda sem textura
  cobColor(x, y, out) {
    const T = this.terreno;
    const fx = (x - T.rx0) / T.rres, fy = (y - T.ry0) / T.rres;
    const i = Math.min(Math.max(Math.floor(fx), 0), T.rw - 2), j = Math.min(Math.max(Math.floor(fy), 0), T.rh - 2);
    const u = Math.min(Math.max(fx - i, 0), 1), v = Math.min(Math.max(fy - j, 0), 1);
    const g = (a, b) => COB[this.cob ? this.cob[(j + b) * T.rw + i + a] : 0] || COB[0];
    out.setRGB(0, 0, 0);
    const add = (cc, wgt) => { out.r += cc.r * wgt; out.g += cc.g * wgt; out.b += cc.b * wgt; };
    add(g(0, 0), (1 - u) * (1 - v)); add(g(1, 0), u * (1 - v)); add(g(0, 1), (1 - u) * v); add(g(1, 1), u * v);
    return out;
  }

  // ------------------------------------------------------------------ malha do terreno de um tile
  tileGeometry(t, step) {
    const T = this.terreno, n = T.n, res = T.res;
    const H = T.tileGrid(t.k);
    const m = (n - 1) / step + 1;
    const nv = m * m + 4 * m;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const col = new Float32Array(nv * 3);
    const hAt = (a, b) => (a >= 0 && b >= 0 && a < n && b < n ? H[b * n + a] : T.height(t.ox + a * res, t.oy + b * res));
    const c = new THREE.Color();
    const put = (k, a, b, dz) => {
      const x = a * res, y = b * res;
      pos[k * 3] = x; pos[k * 3 + 1] = hAt(a, b) + dz; pos[k * 3 + 2] = -y;
      const d = step;
      const dx = (hAt(a + d, b) - hAt(a - d, b)) / (2 * d * res);
      const dy = (hAt(a, b + d) - hAt(a, b - d)) / (2 * d * res);
      const l = Math.hypot(dx, dy, 1);
      nor[k * 3] = -dx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = dy / l;
      uv[k * 2] = x / T.tam; uv[k * 2 + 1] = y / T.tam;
      this.cobColor(t.ox + x, t.oy + y, c);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    };
    for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) put(b * m + a, a * step, b * step, 0);
    const idx = [];
    for (let b = 0; b < m - 1; b++) {
      for (let a = 0; a < m - 1; a++) {
        const p = b * m + a, q = p + 1, r = p + m, s = r + 1;
        idx.push(p, q, s, p, s, r);
      }
    }
    let k = m * m;
    const edges = [
      [...Array(m).keys()].map((a) => [a, 0]),
      [...Array(m).keys()].map((b) => [m - 1, b]),
      [...Array(m).keys()].map((a) => [m - 1 - a, m - 1]),
      [...Array(m).keys()].map((b) => [0, m - 1 - b]),
    ];
    for (const e of edges) {
      const base = k;
      for (const [a, b] of e) put(k++, a * step, b * step, -SKIRT);
      for (let q = 0; q < m - 1; q++) {
        const ta = e[q][1] * m + e[q][0], tb = e[q + 1][1] * m + e[q + 1][0];
        idx.push(ta, base + q, base + q + 1, ta, base + q + 1, tb);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  }

  setTerrain(t, step) {
    const geo = this.tileGeometry(t, step);
    if (t.terrain) { t.terrain.geometry.dispose(); t.terrain.geometry = geo; }
    else {
      t.terrain = new THREE.Mesh(geo, this.bareMat);
      t.terrain.name = 'terreno';
      t.terrain.receiveShadow = true;
      t.group.add(t.terrain);
    }
    t.step = step;
    this.applyMat(t);
  }

  applyMat(t) {
    if (!t.terrain) return;
    t.terrain.material = t.hi ? t.hi.mat : t.lo ? t.lo.mat : this.bareMat;
  }

  // ------------------------------------------------------------------ ciclo
  distRect(x0, y0, x1, y1) {
    const dx = Math.max(x0 - this.cam.x, 0, this.cam.x - x1);
    const dy = Math.max(y0 - this.cam.y, 0, this.cam.y - y1);
    return Math.hypot(dx, dy, this.cam.h * 0.7);
  }

  update(camX, camY, camH, now, budgetMs = 5) {
    this.cam.x = camX; this.cam.y = camY; this.cam.h = Math.max(0, camH);
    this.faixa.update(camX, camY, camH);
    if (now - this.lastTick > 250 || Math.hypot(camX - this.lx, camY - this.ly) > 60) {
      this.lastTick = now; this.lx = camX; this.ly = camY;
      this.plan();
    }
    this.pump();
    const t0 = performance.now();
    while (this.mainTasks.length && performance.now() - t0 < budgetMs) this.mainTasks.shift()[1]();
  }

  // carrega tudo o que é preciso em volta de (x, y) antes de mostrar a cena
  async settle(x, y, h, timeoutMs = 25000, onProgress = null, raio = 2500) {
    const t0 = performance.now();
    this.cam.x = x; this.cam.y = y; this.cam.h = h;
    await this.ready;
    let first = 0;
    for (;;) {
      this.plan(60);
      this.pump();
      while (this.mainTasks.length) this.mainTasks.shift()[1]();
      const perto = this.wantedJobs().filter(([d]) => d < raio).length;
      const pend = perto + this.inflight + this.packs.filter((p) => p.status === 'loading' && p.d < raio).length;
      if (!first) first = Math.max(1, pend);
      onProgress && onProgress(Math.min(1, 1 - pend / first));
      if (!pend && !this.mainTasks.length) break;
      if (performance.now() - t0 > timeoutMs) break;
      await new Promise((r) => setTimeout(r, 30));
    }
  }

  plan(maxTerrain = 10) {
    const q = this.quality;
    for (const t of this.tiles) t.d = this.distRect(t.ox, t.oy, t.ox + this.T, t.oy + this.T);
    for (const p of this.packs) {
      p.d = Math.min(...p.tiles.map((t) => t.d));
      if (p.status === 'none' && p.d < DATA_DIST) this.loadPack(p);
      else if (p.status === 'ok' && p.d > DATA_DIST * 1.7) this.evictPack(p);
    }
    const todo = [];
    for (const t of this.tiles) {
      const step = t.d < 1300 ? 1 : t.d < 3600 ? 2 : 5;
      if (t.step !== step) todo.push([t.d, t, step]);
    }
    todo.sort((a, b) => a[0] - b[0]);
    for (const [, t, step] of todo.slice(0, maxTerrain)) this.setTerrain(t, step);
    this.terrainPending = Math.max(0, todo.length - maxTerrain);
    for (const t of this.tiles) {
      if (t.bld && t.d > q.buildingDist * 1.2) this.dropBuildings(t);
      if (t.trees && t.d > q.treeDist * 1.2) this.dropList(t, 'trees');
      if (t.props && t.d > q.propDist * 1.2) this.dropList(t, 'props');
      if (t.hi && t.d > q.nearGroundDist * 1.3) this.dropGround(t, 'hi');
      if (t.lo && t.d > LOW_DIST * 1.6) this.dropGround(t, 'lo');
      if (!t.data) continue;
      if (!t.trees && !t.treesQ && t.d < q.treeDist) {
        t.treesQ = true;
        this.mainTasks.push([t, () => { t.treesQ = false; if (t.data && t.d < q.treeDist * 1.2 && !t.trees) this.makeTrees(t); }]);
      }
      if (!t.props && !t.propsQ && t.d < q.propDist) {
        t.propsQ = true;
        this.mainTasks.push([t, () => { t.propsQ = false; if (t.data && t.d < q.propDist * 1.2 && !t.props) this.makeProps(t); }]);
      }
    }
    this.mainTasks.sort((a, b) => a[0].d - b[0].d);
  }

  wantedJobs() {
    const q = this.quality;
    const out = [];
    for (const t of this.tiles) {
      if (!t.data) continue;
      if (!t.bld && !t.bldPending && !t.bldFailed && t.d < q.buildingDist && (t.data.b || []).length) out.push([t.d, 'b', t]);
      if (!t.hi && !t.hiPending && t.d < q.nearGroundDist) out.push([t.d * 0.8, 'h', t]);
      if (!t.lo && !t.loPending && !t.hi && t.d < LOW_DIST) out.push([t.d + 900, 'l', t]);
    }
    out.sort((a, b) => a[0] - b[0]);
    return out;
  }

  pump() {
    const max = this.worker ? 3 : 1;
    if (this.inflight >= max) return;
    for (const [, kind, t] of this.wantedJobs()) {
      if (this.inflight >= max) break;
      if (kind === 'b') this.requestBuildings(t);
      else this.requestGround(t, kind === 'h' ? 'hi' : 'lo');
      if (!this.worker) break;
    }
  }

  // ------------------------------------------------------------------ pacotes
  loadPack(p) {
    p.status = 'loading';
    fetch(`caminhada/${p.arquivo}`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then((data) => {
      if (p.status !== 'loading') return;
      p.status = 'ok';
      for (const t of p.tiles) t.data = data[t.key] || { b: [], r: [], l: [], t: [], p: [], f: [], m: [] };
      this.lastTick = -1e9;
    }).catch((e) => { p.status = 'none'; console.warn('pacote', p.arquivo, e); });
  }

  evictPack(p) {
    for (const t of p.tiles) {
      this.dropBuildings(t); this.dropList(t, 'trees'); this.dropList(t, 'props'); this.dropGround(t, 'hi');
      t.data = null;
    }
    p.status = 'none';
  }

  // ------------------------------------------------------------------ prédios
  requestBuildings(t) {
    t.bldPending = true;
    const done = (r) => {
      t.bldPending = false;
      if (!t.data || t.d > this.quality.buildingDist * 1.2) return;
      this.applyBuildings(t, r);
    };
    if (!this.worker) {
      this.mainTasks.unshift([t, () => {
        if (!t.data) { t.bldPending = false; return; }
        done(buildTileBuildingArrays(t.data.b, 0, 0, this.tileTerrain(t)));
      }]);
      return;
    }
    this.call({ type: 'buildings', list: t.data.b, ox: t.ox, oy: t.oy }).then((res) => done(res.result))
      .catch(() => { t.bldPending = false; t.bldFailed = true; });
  }

  applyBuildings(t, r) {
    if (t.bld) this.dropBuildings(t);
    if (!r) { t.bld = { empty: true }; return; }
    const mesh = meshFromArrays(r, this.materials.buildings);
    mesh.name = 'edificios';
    t.group.add(mesh);
    t.bld = mesh;
    this.stats.buildings += r.count;
  }

  dropBuildings(t) {
    if (!t.bld) return;
    if (t.bld.isMesh) {
      t.group.remove(t.bld);
      t.bld.geometry.dispose();
      this.stats.buildings -= t.bld.userData.count || 0;
    }
    t.bld = null;
  }

  // ------------------------------------------------------------------ árvores e mobiliário
  tileTerrain(t) { return { height: (x, y) => this.terreno.height(x + t.ox, y + t.oy) }; }

  makeTrees(t) {
    const list = (t.data.t || []).filter((a) => !this.excluded(t.ox + a[0], t.oy + a[1]));
    t.trees = buildTileTrees(list, 0, 0, this.tileTerrain(t), this.kits.trees);
    for (const m of t.trees) t.group.add(m);
    t.ntrees = list.length;
    this.stats.trees += list.length;
  }

  makeProps(t) {
    const tile = {
      p: (t.data.p || []).filter((a) => !this.excluded(t.ox + a[0], t.oy + a[1])),
      f: (t.data.f || []).filter((a) => !this.excluded(t.ox + a[0], t.oy + a[1])),
    };
    t.props = buildTileProps(tile, 0, 0, this.tileTerrain(t), this.kits.props);
    for (const m of t.props) t.group.add(m);
    t.nlamps = tile.p.length;
    this.stats.lamps += tile.p.length;
  }

  dropList(t, k) {
    if (!t[k]) return;
    for (const m of t[k]) { t.group.remove(m); m.dispose(); }
    t[k] = null;
    if (k === 'trees') this.stats.trees -= t.ntrees || 0;
    if (k === 'props') this.stats.lamps -= t.nlamps || 0;
  }

  // reconstrói árvores e mobiliário dos tiles carregados (depois de novas exclusões)
  refreshVegetation() {
    for (const t of this.tiles) { this.dropList(t, 'trees'); this.dropList(t, 'props'); }
    this.lastTick = -1e9;
  }

  // ------------------------------------------------------------------ chão pintado
  groundSizes(level) {
    if (level === 'hi') return [this.quality.groundTexPx, this.quality.groundTexPx >= 1024 ? 256 : 128];
    return [128, 64];
  }

  requestGround(t, level) {
    const flag = level === 'hi' ? 'hiPending' : 'loPending';
    t[flag] = true;
    const [size, nsize] = this.groundSizes(level);
    const tile = { b: t.data.b, r: t.data.r, l: t.data.l, m: t.data.m, p: t.data.p };
    const keep = () => (level === 'hi' ? t.d < this.quality.nearGroundDist * 1.3 : t.d < LOW_DIST * 1.6);
    if (!this.worker || !this.offscreen) {
      this.mainTasks.push([t, () => {
        t[flag] = false;
        if (!t.data || !keep()) return;
        this.applyGround(t, level, paintTile(tile, size, this.man), paintNight(tile, nsize));
      }]);
      return;
    }
    this.call({ type: 'ground', tile, size, nsize, ox: t.ox, oy: t.oy }).then((res) => {
      t[flag] = false;
      if (!keep()) return;
      const r = res.result;
      this.applyGround(t, level, { data: r.map, size: r.size, rgba: true }, { data: r.night, size: r.nsize, rgba: false });
    }).catch(() => { t[flag] = false; });
  }

  applyGround(t, level, mapImg, nightImg) {
    this.dropGround(t, level);
    const mk = (img, srgb) => {
      let tex;
      if (img && img.data) {
        tex = new THREE.DataTexture(img.data, img.size, img.size, img.rgba ? THREE.RGBAFormat : THREE.RedFormat);
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.unpackAlignment = 1;
        tex.onUpdate = () => { tex.image.data = null; tex.onUpdate = null; };
      } else {
        tex = new THREE.CanvasTexture(img);
      }
      tex.flipY = false;
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = this.aniso;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      return tex;
    };
    const map = mk(mapImg, true), night = mk(nightImg, false);
    t[level] = { map, night, mat: makeTerrainMaterial(map, night) };
    // o de baixa resolução não é mais necessário quando chega o de alta
    if (level === 'hi' && t.lo) this.dropGround(t, 'lo');
    this.applyMat(t);
  }

  dropGround(t, level) {
    const g = t[level];
    if (!g) return;
    t[level] = null;
    this.applyMat(t);
    g.map.dispose(); g.night.dispose(); g.mat.dispose();
  }

  info() {
    let hi = 0, lo = 0, data = 0;
    for (const t of this.tiles) { if (t.hi) hi++; if (t.lo) lo++; if (t.data) data++; }
    return { ...this.stats, hi, lo, data, tiles: this.tiles.length };
  }
}
