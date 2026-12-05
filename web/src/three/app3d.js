// Cena 3D: renderizador (profundidade reversa com buffer de 32 bits quando disponível; logarítmica como
// alternativa), pós-processamento (bloom só à noite + mapeamento de tons), céu/sol/sombras, entorno
// progressivo, monumentos com LOD, rótulos, órbita e caminhada (sem NPCs nem veículos).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SkySystem } from './sky.js';
import { Landmarks } from './landmarks.js';
import { Labels } from './labels.js';
import { World } from '../world/world.js';
import { facadeMaterial, roofMaterials } from './buildings.js';
import { makeTreeKit } from './vegetation.js';
import { makePropKit } from './props.js';
import { initTerrainShared } from './terrainMaterial.js';

const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function clipControlSupported() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ok = !!(gl && gl.getExtension('EXT_clip_control') && gl.getExtension('EXT_color_buffer_float'));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch { return false; }
}

export class App3D {
  constructor(container, { man, data, terrain, quality, assetsBase = '' }) {
    Object.assign(this, { container, man, data, terrain, quality, assetsBase });
    this.reversed = clipControlSupported();
    const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false,
      reversedDepthBuffer: this.reversed, logarithmicDepthBuffer: !this.reversed });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.6;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
    container.appendChild(r.domElement);
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.5, 70000);
    this.uniforms = { uNight: { value: 0 } };
    this.mode = 'orbit';
    this.keys = new Set();
    this.running = false;
    this.anim = null;
    this.night = 0;
    this.hours = 10.5;
    this.frames = 0;
    this.fpsT = performance.now();
    this.fps = 0;
    this.listeners = {};
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, ...a) { for (const fn of this.listeners[ev] || []) fn(...a); }

  async loadTextures(onProgress) {
    const L = new THREE.TextureLoader();
    const base = 'textures/';
    const spec = {
      facade: ['facade_atlas_albedo.png', 'facade_atlas_normal.jpg', 'facade_atlas_orm.jpg', 'facade_atlas_glass.png'],
      roof_flat: ['roof_flat_albedo.jpg', 'roof_flat_normal.jpg', 'roof_flat_orm.jpg'],
      roof_tile: ['roof_tile_albedo.jpg', 'roof_tile_normal.jpg', 'roof_tile_orm.jpg'],
      metal_sheet: ['metal_sheet_albedo.jpg', 'metal_sheet_normal.jpg', 'metal_sheet_orm.jpg'],
      bark: ['bark_albedo.jpg', 'bark_normal.jpg'],
      leaves: ['leaves_albedo.png', 'leaves_normal.jpg'],
      palm: ['palm_frond_albedo.png', 'palm_frond_normal.jpg'],
      wood: ['wood_albedo.jpg'],
      grass: ['grass_albedo.jpg'], asphalt: ['asphalt_albedo.jpg'], pavers: ['pavers_albedo.jpg'], soil: ['soil_albedo.jpg'],
    };
    const keys = ['albedo', 'normal', 'orm', 'glass'];
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const jobs = [];
    const tex = {};
    let done = 0;
    const total = Object.values(spec).reduce((a, v) => a + v.length, 0) + 2;
    const load = (url, srgb, repeat = true) => L.loadAsync(url).then((t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      onProgress && onProgress(++done / total);
      return t;
    });
    for (const [name, files] of Object.entries(spec)) {
      tex[name] = {};
      files.forEach((f, i) => {
        jobs.push(load(base + f, i === 0, name !== 'facade').then((t) => { tex[name][keys[i]] = t; }));
      });
    }
    const g = this.man.chao;
    jobs.push(load(`world/${g.arquivo}`, true, false).then((t) => { tex.ground = t; }));
    jobs.push(load(`world/${g.noite?.arquivo || 'ground_night.jpg'}`, false, false).then((t) => { tex.groundNight = t; }));
    await Promise.all(jobs);
    this.tex = tex;
    return tex;
  }

  async init(onProgress = () => {}) {
    const q = this.quality;
    const tex = await this.loadTextures((f) => onProgress(0.05 + 0.25 * f));
    // nivelamento do terreno sob monumentos pequenos (antes de gerar malhas e edifícios)
    for (const r of this.data.referencias) {
      if (r.nivelar_terreno && r.contorno && r.contorno.length >= 3) this.terrain.flattenPolygon(r.contorno, r.alt - 0.02);
    }
    this.sky = new SkySystem(this.renderer, this.scene);
    initTerrainShared({ grass: tex.grass.albedo, asphalt: tex.asphalt.albedo, pavers: tex.pavers.albedo, soil: tex.soil.albedo },
      this.uniforms, q.name !== 'baixa');
    const materials = { buildings: [facadeMaterial(tex.facade, this.uniforms), ...roofMaterials(tex)] };
    const kits = { trees: makeTreeKit({ bark: tex.bark, leaves: tex.leaves, palm: tex.palm }), props: makePropKit({ wood: tex.wood }, this.uniforms) };
    this.kits = kits;
    this.landmarks = new Landmarks(this.scene, this.data, this.renderer, q);
    this.world = new World({ scene: this.scene, man: this.man, terrain: this.terrain, base: { map: tex.ground, night: tex.groundNight },
      kits, materials, quality: q, renderer: this.renderer, exclusions: this.exclusionZones() });
    this.labels = new Labels(this.container, this.man, (id) => this.emit('pick', id));
    for (const it of this.landmarks.items) {
      if (it.kind === 'torre' && !(it.ref.emissora && it.ref.emissora !== 'não identificada')) {
        this.labels.addPin(it, 'Torre (emissora não identificada)', 'torre');
      } else if (it.kind === 'torre') {
        this.labels.addPin(it, `Torre ${it.ref.emissora}`, 'torre');
      } else {
        this.labels.addPin(it, it.ref.nome_na_lista || it.ref.nome, it.ref.status === 'provisoria' ? 'provisoria' : '');
      }
    }
    this.setupPost();
    this.setupControls();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.setTime(this.hours);
    this.applyQuality(q, true);
    // câmera inicial: centro histórico visto do sul-sudeste
    const tgt = new THREE.Vector3(60, this.terrain.height(60, -40), 40);
    this.orbit.target.copy(tgt);
    const az = 160 * DEG, el = 30 * DEG, dist = 780;
    this.camera.position.set(tgt.x + Math.sin(az) * Math.cos(el) * dist, tgt.y + Math.sin(el) * dist, tgt.z - Math.cos(az) * Math.cos(el) * dist);
    this.orbit.update();
    await Promise.all([
      this.landmarks.loadInitial((f) => onProgress(0.3 + 0.4 * f)),
      this.world.settle(tgt.x, -tgt.z, 300).then(() => onProgress(0.9)),
    ]);
    onProgress(1);
  }

  // áreas dos monumentos onde não se colocam árvores nem postes do entorno
  exclusionZones() {
    const out = [];
    const all = [...this.data.referencias, ...this.data.torres];
    for (const r of all) {
      const m = r.modelo;
      if (!m || !m.bbox) continue;
      const x = m.x ?? r.x, y = m.y ?? r.y;
      const bb = [x + m.bbox[0][0], y + m.bbox[0][1], x + m.bbox[1][0], y + m.bbox[1][1]];
      let ring = null;
      if (r.contorno && r.contorno.length >= 3 && r.contorno.every(([a, b]) => a > bb[0] - 6 && a < bb[2] + 6 && b > bb[1] - 6 && b < bb[3] + 6)) ring = r.contorno;
      out.push({ bbox: bb, ring });
    }
    return out;
  }

  setupPost() {
    const r = this.renderer;
    this.rt = null;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.35, 0.95);
    this.output = new OutputPass();
    this.output.renderToScreen = true;
  }

  makeTarget(w, h) {
    if (this.rt) { this.rt.dispose(); this.rt.depthTexture?.dispose(); }
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.quality.antialias ? 4 : 0,
      resolveDepthBuffer: false });
    if (this.reversed) {
      rt.depthTexture = new THREE.DepthTexture(w, h);
      rt.depthTexture.type = THREE.FloatType;
    }
    this.rt = rt;
    this.rtAA = this.quality.antialias;
  }

  setupControls() {
    const cam = this.camera, el = this.renderer.domElement;
    const o = new OrbitControls(cam, el);
    o.enableDamping = true;
    o.dampingFactor = 0.08;
    o.screenSpacePanning = false;
    o.maxPolarAngle = 88 * DEG;
    o.minDistance = 4;
    o.maxDistance = 16000;
    o.zoomToCursor = true;
    o.addEventListener('start', () => { this.anim = null; });
    this.orbit = o;
    this.plc = new PointerLockControls(cam, el);
    this.plc.pointerSpeed = 0.8;
    el.addEventListener('click', () => { if (this.mode === 'walk' && !this.plc.isLocked) this.plc.lock(); });
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    // seleção por clique (sem arrastar)
    let down = null;
    el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', (e) => {
      if (!down || e.button !== 0 || this.plc.isLocked) return;
      if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const rect = el.getBoundingClientRect();
      const p = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(p, this.camera);
      const hits = ray.intersectObject(this.landmarks.group, true);
      for (const h of hits) {
        let n = h.object;
        while (n && !(n.userData && n.userData.id)) n = n.parent;
        if (n) { this.emit('pick', n.userData.id); break; }
      }
    });
  }

  setMode(mode) {
    if (mode === this.mode) return;
    const cam = this.camera;
    if (mode === 'walk') {
      // desce até o chão no ponto de interesse, olhando na mesma direção
      const t = this.orbit.target;
      const dir = new THREE.Vector3().subVectors(t, cam.position).setY(0).normalize();
      const g = this.terrain.height(t.x, -t.z);
      cam.position.set(t.x - dir.x * 25, 0, t.z - dir.z * 25);
      cam.position.y = this.terrain.height(cam.position.x, -cam.position.z) + 1.7;
      cam.lookAt(t.x, g + 4, t.z);
      this.orbit.enabled = false;
    } else {
      this.plc.unlock();
      const dir = new THREE.Vector3();
      cam.getWorldDirection(dir);
      dir.y = 0; dir.normalize();
      const t = cam.position.clone().addScaledVector(dir, 40);
      t.y = this.terrain.height(t.x, -t.z);
      cam.position.y = Math.max(cam.position.y + 25, t.y + 20);
      cam.position.addScaledVector(dir, -30);
      this.orbit.target.copy(t);
      this.orbit.enabled = true;
      this.orbit.update();
    }
    this.mode = mode;
    this.anim = null;
  }

  setTime(h) {
    this.hours = h;
    const night = this.sky.setTime(h);
    this.night = night;
    this.uniforms.uNight.value = night;
    this.landmarks?.setNight(night);
    this.kits?.props.setNight(night);
    this.renderer.toneMappingExposure = 0.58 + 0.55 * night;
    this.bloom.enabled = this.quality.bloom && night > 0.05;
  }

  applyQuality(q, initial = false) {
    const prev = this.quality;
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.landmarks.quality = q;
    this.sky.setFogDensity(q.fog);
    this.bloom.enabled = q.bloom && this.night > 0.05;
    if (!initial) this.world.setQuality(q);
    if (initial || prev.antialias !== q.antialias || prev.pixelRatio !== q.pixelRatio) this.resize();
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    const W = Math.floor(w * pr), H = Math.floor(h * pr);
    if (!this.rt || this.rtAA !== this.quality.antialias) this.makeTarget(W, H);
    else this.rt.setSize(W, H);
    this.bloom.setSize(W, H);
    this.labels?.setSize(w, h);
  }

  // ---------------------------------------------------------------- navegação
  focusOf(it) {
    return it.group.position.clone().add(it.center);
  }

  flyTo(id, { instant = false } = {}) {
    const it = this.landmarks.byId(id);
    if (!it) return false;
    if (this.mode !== 'orbit') { this.setMode('orbit'); this.emit('mode', 'orbit'); }
    const r = it.ref;
    const torre = it.kind === 'torre';
    const c = this.focusOf(it);
    if (torre) c.y = it.group.position.y + it.top * 0.4;
    const az = (r.fachada_azimute ?? (torre ? 205 : 160)) * DEG;
    const dist = clamp(it.size * (torre ? 1.5 : 1.2), 40, 650);
    const el = (torre ? 10 : 22) * DEG;
    const pos = new THREE.Vector3(c.x + Math.sin(az) * Math.cos(el) * dist, c.y + Math.sin(el) * dist, c.z - Math.cos(az) * Math.cos(el) * dist);
    pos.y = Math.max(pos.y, this.terrain.height(pos.x, -pos.z) + 4);
    this.animateTo(pos, c, instant ? 0 : 2.0);
    return true;
  }

  flyToPoint(x, y) {
    if (this.mode === 'walk') {
      this.camera.position.set(x, this.terrain.height(x, y) + 1.7, -y);
      return;
    }
    const off = this.camera.position.clone().sub(this.orbit.target);
    const t = new THREE.Vector3(x, this.terrain.height(x, y), -y);
    this.animateTo(t.clone().add(off), t, 1.4);
  }

  animateTo(pos, target, dur) {
    if (dur <= 0) {
      this.camera.position.copy(pos);
      this.orbit.target.copy(target);
      this.orbit.update();
      this.anim = null;
      return;
    }
    const from = this.camera.position.clone(), fromT = this.orbit.target.clone();
    const hd = Math.hypot(pos.x - from.x, pos.z - from.z);
    this.anim = { from, fromT, to: pos.clone(), toT: target.clone(), t0: performance.now(), dur: dur * 1000 * clamp(0.6 + hd / 3000, 0.6, 1.6),
      arc: Math.min(900, hd * 0.22) };
  }

  // ---------------------------------------------------------------- ciclo
  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      this.frame(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  stop() { this.running = false; this.plc.unlock(); }

  frame(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const cam = this.camera;
    this.renderer.info.reset();
    if (this.anim) {
      const a = this.anim;
      const t = clamp((now - a.t0) / a.dur, 0, 1);
      const e = ease(t);
      cam.position.lerpVectors(a.from, a.to, e);
      cam.position.y += Math.sin(Math.PI * t) * a.arc;
      this.orbit.target.lerpVectors(a.fromT, a.toT, e);
      cam.lookAt(this.orbit.target);
      if (t >= 1) { this.anim = null; this.orbit.update(); }
    } else if (this.mode === 'orbit') {
      this.orbit.update();
      const t = this.orbit.target;
      const dy = (this.terrain.height(t.x, -t.z) - t.y) * 0.12;
      if (Math.abs(dy) > 1e-3 && !this.orbitBusy()) { t.y += dy; cam.position.y += dy; }
    } else {
      this.walk(dt);
    }
    const g = this.terrain.height(cam.position.x, -cam.position.z);
    if (cam.position.y < g + 1.2) cam.position.y = g + 1.2;
    const hag = cam.position.y - g;
    // plano próximo adaptativo (precisão de profundidade no caminho logarítmico/24 bits)
    const near = this.reversed ? clamp(hag * 0.05, 0.25, 4) : clamp(hag * 0.12, 0.3, 40);
    if (Math.abs(near - cam.near) / cam.near > 0.15) { cam.near = near; cam.updateProjectionMatrix(); }
    // entorno, monumentos, sombra
    const focus = this.mode === 'orbit' ? this.orbit.target : cam.position.clone().add(cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize().multiplyScalar(25));
    this.world.update(cam.position.x, -cam.position.z, hag, now, this.anim ? 3 : 5);
    this.landmarks.update(cam);
    const dist = cam.position.distanceTo(this.orbit.target);
    const q = this.quality;
    const range = this.mode === 'orbit' ? clamp(dist * 0.85, q.shadowRange * 0.35, q.shadowRange * 2.5) : q.shadowRange * 0.5;
    this.sky.updateShadow(focus, range, q.shadowMap);
    this.sky.followCamera(cam);
    // render: cena -> alvo HDR (MSAA) -> bloom (noite) -> tons/sRGB na tela
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.render(this.scene, cam);
    if (this.bloom.enabled) this.bloom.render(r, null, this.rt, dt, false);
    this.output.render(r, null, this.rt);
    r.setRenderTarget(null);
    this.labels.update(cam, r, hag);
    this.frames++;
    if (now - this.fpsT > 500) {
      this.fps = (this.frames * 1000) / (now - this.fpsT);
      this.frames = 0;
      this.fpsT = now;
      this.emit('stats', this.stats());
    }
    if (!this.mmT || now - this.mmT > 100) {
      this.mmT = now;
      const d = cam.getWorldDirection(new THREE.Vector3());
      const c = this.mode === 'orbit' ? this.orbit.target : cam.position;
      this.emit('minimap', { cx: c.x, cy: -c.z, camx: cam.position.x, camy: -cam.position.z, heading: Math.atan2(d.x, -d.z) });
    }
  }

  orbitBusy() { return false; }

  walk(dt) {
    const k = this.keys;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const cam = this.camera;
    if (f || s) {
      const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? 14 : 4.2;
      const fw = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      const rt = new THREE.Vector3().crossVectors(fw, cam.up).normalize();
      cam.position.addScaledVector(fw, f * speed * dt).addScaledVector(rt, s * speed * dt);
    }
    const g = this.terrain.height(cam.position.x, -cam.position.z) + 1.7;
    cam.position.y += (g - cam.position.y) * Math.min(1, dt * 10);
  }

  stats() {
    const i = this.renderer.info;
    const w = this.world.info();
    const mem = performance.memory ? ` · ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB JS` : '';
    return `${Math.round(this.fps)} fps · ${i.render.calls} chamadas · ${Math.round(i.render.triangles / 1000)} mil triângulos · ` +
      `${w.buildings.toLocaleString('pt-BR')} edifícios · ${w.trees.toLocaleString('pt-BR')} árvores${mem}`;
  }

  select(id) { this.labels.select(id); }
}
