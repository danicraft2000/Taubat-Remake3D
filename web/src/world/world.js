// Carregamento progressivo do entorno em volta da câmera: terreno em níveis de detalhe (trechos de 500 m
// perto, superblocos de 2 km longe, anel de serras no horizonte), chão pintado de alta resolução, edifícios
// (gerados no worker), árvores e mobiliário. O que sai do raio é descartado (memória limitada, ex.: 8 GB).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TERRAIN_CHUNK, signedDistance } from '../three/terrain.js';
import { meshFromArrays } from '../three/buildings.js';
import { buildTileTrees } from '../three/vegetation.js';
import { buildTileProps } from '../three/props.js';
import { paintTile, paintNight } from '../three/groundPainter.js';
import { makeTerrainMaterial } from '../three/terrainMaterial.js';

const SUPER = 4; // trechos por superbloco

export class World {
  constructor({ scene, man, terrain, base, kits, materials, quality, exclusions, renderer }) {
    Object.assign(this, { scene, man, terrain, kits, materials, quality, exclusions: exclusions || [] });
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.root = new THREE.Group();
    this.root.name = 'entorno';
    scene.add(this.root);
    this.baseMat = makeTerrainMaterial(base.map, base.night);
    this.tiles = new Map();
    this.packs = new Map();
    this.chunks = new Map();
    this.supers = new Map();
    this.jobs = new Map();
    this.inflight = 0;
    this.seq = 0;
    this.lastTick = -1e9;
    this.cam = { x: 0, y: 0, h: 100 };
    this.mainTasks = [];
    this.terrainPending = 0;
    this.stats = { buildings: 0, tiles: 0, trees: 0, lamps: 0 };
    this.chunkSize = TERRAIN_CHUNK * terrain.res;
    this.ncx = (terrain.w - 1) / TERRAIN_CHUNK;
    this.ncy = (terrain.h - 1) / TERRAIN_CHUNK;
    // horizonte (serras do Vale do Paraíba e da Mantiqueira)
    const hz = new THREE.Mesh(terrain.horizonGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    hz.name = 'horizonte';
    hz.receiveShadow = false;
    this.root.add(hz);
    this.horizon = hz;
    this.startWorker();
  }

  startWorker() {
    try {
      this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    } catch (e) {
      console.warn('worker indisponível; geração na thread principal', e);
      this.worker = null;
      this.ready = Promise.resolve();
      return;
    }
    this.worker.onerror = (e) => {
      console.warn('worker falhou; geração na thread principal', e.message || e);
      this.worker.terminate();
      this.worker = null;
      this.offscreen = false;
      for (const j of this.jobs.values()) j.reject('worker');
      this.jobs.clear();
      this.inflight = 0;
    };
    this.worker.onmessage = (e) => {
      const j = this.jobs.get(e.data.id);
      if (!j) return;
      this.jobs.delete(e.data.id);
      this.inflight--;
      if (e.data.error) { console.warn('worker:', e.data.error); j.reject(e.data.error); } else j.resolve(e.data);
    };
    const man = { chao: this.man.chao, classes_via: this.man.classes_via };
    this.ready = this.call({ type: 'init', terrain: this.terrain.data(), man }).then((r) => { this.offscreen = r.offscreen; })
      .catch(() => {});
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
    const sizeChanged = q.groundTexPx !== this.quality.groundTexPx;
    this.quality = q;
    if (sizeChanged) for (const t of this.tiles.values()) this.dropGround(t);
    this.lastTick = -1e9;
  }

  // ------------------------------------------------------------------ geometria auxiliar
  tileKey(i, j) { return `${i}_${j}`; }

  distRect(x0, y0, x1, y1) {
    const dx = Math.max(x0 - this.cam.x, 0, this.cam.x - x1);
    const dy = Math.max(y0 - this.cam.y, 0, this.cam.y - y1);
    return Math.hypot(dx, dy, this.cam.h * 0.7);
  }

  excluded(x, y) {
    for (const e of this.exclusions) {
      const [x0, y0, x1, y1] = e.bbox;
      if (x < x0 - 3 || x > x1 + 3 || y < y0 - 3 || y > y1 + 3) continue;
      if (!e.ring || signedDistance(x, y, e.ring) < 3) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ ciclo
  update(camX, camY, camH, now, budgetMs = 5) {
    this.cam.x = camX; this.cam.y = camY; this.cam.h = Math.max(0, camH);
    if (now - this.lastTick > 250 || Math.hypot(camX - this.lx, camY - this.ly) > 60) {
      this.lastTick = now; this.lx = camX; this.ly = camY;
      this.plan();
    }
    this.pump();
    const t0 = performance.now();
    while (this.mainTasks.length && performance.now() - t0 < budgetMs) this.mainTasks.shift()[1]();
  }

  // Força tudo o que é necessário em volta da câmera (tela de carregamento).
  async settle(camX, camY, camH, timeoutMs = 20000) {
    const t0 = performance.now();
    this.cam.x = camX; this.cam.y = camY; this.cam.h = camH;
    await this.ready;
    for (;;) {
      this.plan();
      this.pump();
      while (this.mainTasks.length) this.mainTasks.shift()[1]();
      const busy = this.inflight > 0 || this.terrainPending > 0 || [...this.packs.values()].some((p) => p.status === 'loading');
      if (!busy && !this.mainTasks.length && !this.wantedJobs().length) break;
      if (performance.now() - t0 > timeoutMs) break;
      await new Promise((r) => setTimeout(r, 30));
    }
  }

  plan() {
    const q = this.quality;
    const m = this.man;
    // pacotes regionais (4x4 tiles)
    const reg = m.region * m.tile;
    for (const r of m.regioes) {
      const x0 = m.x0 + r.i * reg, y0 = m.y0 + r.j * reg;
      const d = this.distRect(x0, y0, x0 + reg, y0 + reg);
      const key = `${r.i}_${r.j}`;
      if (d < q.regionLoad && !this.packs.has(key)) this.loadPack(key, r.file);
    }
    this.evictPacks();
    // tiles: distância e descarte
    for (const t of this.tiles.values()) {
      t.d = this.distRect(t.ox, t.oy, t.ox + m.tile, t.oy + m.tile);
      if (t.bld && t.d > q.buildingDist * 1.2) this.dropBuildings(t);
      if (t.trees && t.d > q.treeDist * 1.2) this.dropList(t, 'trees');
      if (t.props && t.d > q.propDist * 1.2) this.dropList(t, 'props');
      if (t.ground && t.d > q.nearGroundDist * 1.3) this.dropGround(t);
      if (!t.trees && t.treesQueued !== true && t.d < q.treeDist && t.data) {
        t.treesQueued = true;
        this.mainTasks.push([t, () => { t.treesQueued = false; if (t.d < q.treeDist * 1.2 && !t.trees) this.makeTrees(t); }]);
      }
      if (!t.props && t.propsQueued !== true && t.d < q.propDist && t.data) {
        t.propsQueued = true;
        this.mainTasks.push([t, () => { t.propsQueued = false; if (t.d < q.propDist * 1.2 && !t.props) this.makeProps(t); }]);
      }
    }
    this.mainTasks.sort((a, b) => (a[0] ? a[0].d : 0) - (b[0] ? b[0].d : 0));
    this.planTerrain();
  }

  wantedJobs() {
    const q = this.quality;
    const out = [];
    for (const t of this.tiles.values()) {
      if (!t.data) continue;
      if (!t.bld && !t.bldPending && !t.bldFailed && t.d < q.buildingDist && (t.data.b || []).length) out.push([t.d, 'b', t]);
      if (!t.ground && !t.groundPending && t.d < q.nearGroundDist) out.push([t.d * 0.8, 'g', t]);
    }
    out.sort((a, b) => a[0] - b[0]);
    return out;
  }

  pump() {
    if (!this.worker) { this.pumpMain(); return; }
    if (this.inflight >= 2) return;
    const wanted = this.wantedJobs();
    for (const [, kind, t] of wanted) {
      if (this.inflight >= 2) break;
      if (kind === 'b') this.requestBuildings(t); else this.requestGround(t);
    }
  }

  pumpMain() {
    const wanted = this.wantedJobs().slice(0, 1);
    for (const [, kind, t] of wanted) {
      if (kind === 'b') {
        t.bldPending = true;
        import('../three/buildingsCore.js').then(({ buildTileBuildingArrays }) => {
          t.bldPending = false;
          const r = buildTileBuildingArrays(t.data.b, t.ox, t.oy, this.terrain);
          this.applyBuildings(t, r);
        });
      } else {
        t.groundPending = true;
        const map = paintTile(t.data, this.quality.groundTexPx, this.man);
        const night = paintNight(t.data, this.nightSize());
        t.groundPending = false;
        this.applyGround(t, map, night);
      }
    }
  }

  nightSize() { return this.quality.groundTexPx >= 1024 ? 256 : 128; }

  // ------------------------------------------------------------------ pacotes
  loadPack(key, file) {
    const p = { status: 'loading', key };
    this.packs.set(key, p);
    fetch(`world/${file}`).then((r) => r.json()).then((data) => {
      p.status = 'ok';
      for (const [k, tile] of Object.entries(data)) {
        const [i, j] = k.split('_').map(Number);
        let t = this.tiles.get(k);
        if (!t) {
          t = { key: k, i, j, ox: this.man.x0 + i * this.man.tile, oy: this.man.y0 + j * this.man.tile, d: Infinity, pack: key };
          this.tiles.set(k, t);
        }
        t.data = tile;
        t.d = this.distRect(t.ox, t.oy, t.ox + this.man.tile, t.oy + this.man.tile);
      }
      this.lastTick = -1e9;
    }).catch((e) => { p.status = 'erro'; console.warn('pacote', key, e); });
  }

  evictPacks() {
    if (this.packs.size <= 9) return;
    const m = this.man, reg = m.region * m.tile;
    const far = [...this.packs.values()].filter((p) => p.status === 'ok').map((p) => {
      const [i, j] = p.key.split('_').map(Number);
      const x0 = m.x0 + i * reg, y0 = m.y0 + j * reg;
      return [this.distRect(x0, y0, x0 + reg, y0 + reg), p];
    }).filter(([d]) => d > this.quality.regionLoad * 1.25).sort((a, b) => b[0] - a[0]);
    for (const [, p] of far) {
      if (this.packs.size <= 9) break;
      for (const t of [...this.tiles.values()]) {
        if (t.pack !== p.key) continue;
        this.dropBuildings(t); this.dropList(t, 'trees'); this.dropList(t, 'props'); this.dropGround(t);
        this.tiles.delete(t.key);
      }
      this.packs.delete(p.key);
    }
  }

  // ------------------------------------------------------------------ edifícios
  requestBuildings(t) {
    t.bldPending = true;
    this.call({ type: 'buildings', list: t.data.b, ox: t.ox, oy: t.oy }).then((res) => {
      t.bldPending = false;
      if (!this.tiles.has(t.key) || t.d > this.quality.buildingDist * 1.2) return;
      this.applyBuildings(t, res.result);
    }).catch(() => { t.bldPending = false; t.bldFailed = true; });
  }

  applyBuildings(t, r) {
    if (t.bld) this.dropBuildings(t);
    if (!r) { t.bld = { empty: true }; return; }
    const mesh = meshFromArrays(r, this.materials.buildings);
    mesh.name = `edificios_${t.key}`;
    this.root.add(mesh);
    t.bld = mesh;
    this.stats.buildings += r.count;
  }

  dropBuildings(t) {
    if (!t.bld) return;
    if (t.bld.isMesh) {
      this.root.remove(t.bld);
      t.bld.geometry.dispose();
      this.stats.buildings -= t.bld.userData.count || 0;
    }
    t.bld = null;
  }

  // ------------------------------------------------------------------ árvores e mobiliário
  makeTrees(t) {
    const list = (t.data.t || []).filter((a) => !this.excluded(t.ox + a[0], t.oy + a[1]));
    t.trees = buildTileTrees(list, t.ox, t.oy, this.terrain, this.kits.trees);
    for (const m of t.trees) this.root.add(m);
    this.stats.trees += list.length;
    t.ntrees = list.length;
  }

  makeProps(t) {
    const tile = {
      p: (t.data.p || []).filter((a) => !this.excluded(t.ox + a[0], t.oy + a[1])),
      f: (t.data.f || []).filter((a) => !this.excluded(t.ox + a[0], t.oy + a[1])),
    };
    t.props = buildTileProps(tile, t.ox, t.oy, this.terrain, this.kits.props);
    for (const m of t.props) this.root.add(m);
    this.stats.lamps += tile.p.length;
    t.nlamps = tile.p.length;
  }

  dropList(t, k) {
    if (!t[k]) return;
    for (const m of t[k]) { this.root.remove(m); m.dispose(); }
    t[k] = null;
    if (k === 'trees') this.stats.trees -= t.ntrees || 0;
    if (k === 'props') this.stats.lamps -= t.nlamps || 0;
  }

  // ------------------------------------------------------------------ chão pintado
  requestGround(t) {
    t.groundPending = true;
    if (!this.offscreen) {
      this.mainTasks.push([t, () => {
        const map = paintTile(t.data, this.quality.groundTexPx, this.man);
        const night = paintNight(t.data, this.nightSize());
        t.groundPending = false;
        this.applyGround(t, map, night);
      }]);
      return;
    }
    this.call({ type: 'ground', tile: { b: t.data.b, r: t.data.r, l: t.data.l, m: t.data.m, p: t.data.p },
      size: this.quality.groundTexPx, nsize: this.nightSize() }).then((res) => {
      t.groundPending = false;
      if (!this.tiles.has(t.key) || t.d > this.quality.nearGroundDist * 1.3) return;
      const r = res.result;
      this.applyGround(t, { data: r.map, size: r.size, rgba: true }, { data: r.night, size: r.nsize, rgba: false });
    }).catch(() => { t.groundPending = false; });
  }

  applyGround(t, mapImg, nightImg) {
    this.dropGround(t);
    const g = this.terrain.ground;
    const gw = g.x1 - g.x0, gh = g.y1 - g.y0, T = this.man.tile;
    const mk = (img, srgb) => {
      let tex;
      if (img && img.data) {
        tex = new THREE.DataTexture(img.data, img.size, img.size, img.rgba ? THREE.RGBAFormat : THREE.RedFormat);
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.unpackAlignment = 1;
        tex.onUpdate = () => { tex.image.data = null; tex.onUpdate = null; }; // pixels já estão na GPU
      } else {
        tex = new THREE.Texture(img);
      }
      tex.flipY = false;
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = this.aniso;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.repeat.set(gw / T, gh / T);
      tex.offset.set((g.x0 - t.ox) / T, (g.y0 - t.oy) / T);
      tex.needsUpdate = true;
      return tex;
    };
    const map = mk(mapImg, true), night = mk(nightImg, false);
    t.ground = { map, night, mat: makeTerrainMaterial(map, night) };
    const c = this.chunks.get(this.chunkKeyOfTile(t));
    if (c && c.mesh) c.mesh.material = t.ground.mat;
  }

  dropGround(t) {
    if (!t.ground) return;
    const c = this.chunks.get(this.chunkKeyOfTile(t));
    if (c && c.mesh && c.mesh.material === t.ground.mat) c.mesh.material = this.baseMat;
    for (const k of ['map', 'night']) t.ground[k].dispose();
    t.ground.mat.dispose();
    t.ground = null;
  }

  // ------------------------------------------------------------------ terreno
  // trecho (ci, cj) do terreno <-> tile (ci - 1, cj - 1) do mundo (ambos de 500 m, origens deslocadas 500 m)
  chunkKeyOfTile(t) {
    const ci = Math.round((t.ox - this.terrain.x0) / this.chunkSize), cj = Math.round((t.oy - this.terrain.y0) / this.chunkSize);
    return `${ci}_${cj}`;
  }

  tileOfChunk(ci, cj) {
    const i = Math.round((this.terrain.x0 + ci * this.chunkSize - this.man.x0) / this.man.tile);
    const j = Math.round((this.terrain.y0 + cj * this.chunkSize - this.man.y0) / this.man.tile);
    return this.tiles.get(`${i}_${j}`);
  }

  stepFor(d) {
    const q = this.quality;
    if (d < Math.max(700, q.nearGroundDist * 0.8)) return 1;
    if (d < 1800) return 2;
    if (d < q.regionLoad) return 5;
    return 0; // superbloco
  }

  planTerrain(maxBuild = 8) {
    const S = this.chunkSize;
    const wantA = new Map();
    for (let cj = 0; cj < this.ncy; cj++) {
      for (let ci = 0; ci < this.ncx; ci++) {
        const x0 = this.terrain.x0 + ci * S, y0 = this.terrain.y0 + cj * S;
        const d = this.distRect(x0, y0, x0 + S, y0 + S);
        const step = this.stepFor(d);
        if (step) wantA.set(`${ci}_${cj}`, [step, d]);
      }
    }
    for (const [k, c] of this.chunks) {
      if (!wantA.has(k)) { this.disposeChunk(c); this.chunks.delete(k); }
    }
    const todo = [...wantA].filter(([k, [step]]) => { const c = this.chunks.get(k); return !c || c.step !== step; })
      .sort((a, b) => a[1][1] - b[1][1]);
    this.terrainPending = Math.max(0, todo.length - maxBuild);
    for (const [k, [step]] of todo.slice(0, maxBuild)) {
      const c = this.chunks.get(k);
      const [ci, cj] = k.split('_').map(Number);
      const geo = this.terrain.chunkGeometry(ci, cj, step);
      const t = this.tileOfChunk(ci, cj);
      const mat = t && t.ground ? t.ground.mat : this.baseMat;
      if (c) { c.mesh.geometry.dispose(); c.mesh.geometry = geo; c.mesh.material = mat; c.step = step; continue; }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `terreno_${k}`;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      this.chunks.set(k, { mesh, step });
    }
    // superblocos (passo de 100 m) cobrindo os trechos que não existem individualmente
    const nsx = Math.ceil(this.ncx / SUPER), nsy = Math.ceil(this.ncy / SUPER);
    for (let sj = 0; sj < nsy; sj++) {
      for (let si = 0; si < nsx; si++) {
        const members = [];
        for (let b2 = 0; b2 < SUPER; b2++) {
          for (let a2 = 0; a2 < SUPER; a2++) {
            const ci = si * SUPER + a2, cj = sj * SUPER + b2;
            if (ci < this.ncx && cj < this.ncy && !this.chunks.has(`${ci}_${cj}`)) members.push([ci, cj]);
          }
        }
        const sk = `${si}_${sj}`;
        const sig = members.map((p) => p.join(',')).join(';');
        const cur = this.supers.get(sk);
        if (cur && cur.sig === sig) continue;
        if (cur) { this.root.remove(cur.mesh); cur.mesh.geometry.dispose(); this.supers.delete(sk); }
        if (!members.length) continue;
        const geo = mergeGeometries(members.map(([ci, cj]) => this.terrain.chunkGeometry(ci, cj, 10)));
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, this.baseMat);
        mesh.name = `terreno_super_${sk}`;
        mesh.receiveShadow = true;
        this.root.add(mesh);
        this.supers.set(sk, { mesh, sig });
      }
    }
  }

  disposeChunk(c) {
    this.root.remove(c.mesh);
    c.mesh.geometry.dispose();
  }

  info() {
    let ground = 0;
    for (const t of this.tiles.values()) if (t.ground) ground++;
    return { ...this.stats, chunks: this.chunks.size, supers: this.supers.size, painted: ground, packs: this.packs.size };
  }
}
