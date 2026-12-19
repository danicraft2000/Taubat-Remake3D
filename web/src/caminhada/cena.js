// Cena 3D do jogo: renderizador (profundidade reversa de 32 bits quando há suporte, logarítmica como
// alternativa; plano distante de 120 km para as serras), pós-processamento (bloom à noite, mapeamento de
// tons), céu/sol pela hora do relógio do jogo, mundo do corredor, rótulos HTML e câmeras: órbita livre,
// seguir um alvo, cinema (cerimônias) e caminhante.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { SkySystem } from '../three/sky.js';
import { facadeMaterial, roofMaterials } from '../three/buildings.js';
import { makeTreeKit } from '../three/vegetation.js';
import { makePropKit } from '../three/props.js';
import { initTerrainShared } from '../three/terrainMaterial.js';
import { Landmarks } from '../three/landmarks.js';
import { MundoCorredor } from './mundo.js';
import { baixarBinario } from '../core/binario.js';

export const DEG = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function clipControlSupported() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ok = !!(gl && gl.getExtension('EXT_clip_control') && gl.getExtension('EXT_color_buffer_float'));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch { return false; }
}

export class Cena {
  constructor(container, { dados, quality }) {
    Object.assign(this, { container, dados, quality });
    this.terreno = dados.terreno;
    this.rota = dados.rota;
    this.reversed = clipControlSupported();
    const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false,
      reversedDepthBuffer: this.reversed, logarithmicDepthBuffer: !this.reversed, preserveDrawingBuffer: false });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.6;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
    container.appendChild(r.domElement);
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.5, 120000);
    this.uniforms = { uNight: { value: 0 } };
    this.hooks = [];
    this.night = 0;
    this.hours = -1;
    this.doy = 15;
    this.mode = 'orbita';
    this.follow = null;
    this.cine = null;
    this.anim = null;
    this.running = false;
    this.frames = 0;
    this.fps = 0;
    this.fpsT = performance.now();
    this.keys = new Set();
    this.skyT = 0;
  }

  onFrame(fn) { this.hooks.push(fn); }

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
    const tex = {};
    let done = 0;
    const total = Object.values(spec).reduce((a, v) => a + v.length, 0);
    const jobs = [];
    for (const [name, files] of Object.entries(spec)) {
      tex[name] = {};
      files.forEach((f, i) => {
        jobs.push(L.loadAsync(base + f).then((t) => {
          t.colorSpace = i === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          if (name !== 'facade') t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = aniso;
          tex[name][keys[i]] = t;
          onProgress && onProgress(++done / total);
        }));
      });
    }
    await Promise.all(jobs);
    this.tex = tex;
    return tex;
  }

  async init(onProgress = () => {}) {
    const q = this.quality;
    const d = this.dados;
    const [tex, cob, lm] = await Promise.all([
      this.loadTextures((f) => onProgress(0.3 * f)),
      baixarBinario(`caminhada/${d.rj.regional.cobertura.arquivo}`).catch(() => null),
      fetch('data/landmarks.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    this.sky = new SkySystem(this.renderer, this.scene);
    initTerrainShared({ grass: tex.grass.albedo, asphalt: tex.asphalt.albedo, pavers: tex.pavers.albedo, soil: tex.soil.albedo },
      this.uniforms, q.name !== 'baixa');
    this.kits = { trees: makeTreeKit({ bark: tex.bark, leaves: tex.leaves, palm: tex.palm }), props: makePropKit({ wood: tex.wood }, this.uniforms) };
    const materials = { buildings: [facadeMaterial(tex.facade, this.uniforms), ...roofMaterials(tex)] };
    this.mundo = new MundoCorredor({ scene: this.scene, dados: d, cobertura: cob, kits: this.kits, materials, quality: q,
      renderer: this.renderer });
    // Taubaté Shopping: o modelo do app Taubaté 3D, na mesma posição (a rota passa na frente dele)
    const refs = (lm?.referencias || []).filter((r) => r.id === 'taubate-shopping' && r.modelo);
    this.landmarks = new Landmarks(this.scene, { referencias: refs, torres: [] }, this.renderer, q);
    for (const r of refs) {
      const m = r.modelo, x = m.x ?? r.x, y = m.y ?? r.y;
      this.mundo.excluirRet(x + m.bbox[0][0] - 4, y + m.bbox[0][1] - 4, x + m.bbox[1][0] + 4, y + m.bbox[1][1] + 4);
    }
    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'rotulos';
    Object.assign(this.labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    this.container.appendChild(this.labels.domElement);
    this.labelScene = new THREE.Scene();
    this.setupPost();
    this.setupControls();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.sky.setFogDensity(this.fogFor(q));
    this.landmarks.loadInitial().catch(() => {});
    onProgress(0.35);
  }

  fogFor(q) { return q.fog * 0.26; }

  setupPost() {
    this.rt = null;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.4, 0.92);
    this.output = new OutputPass();
    this.output.renderToScreen = true;
  }

  makeTarget(w, h) {
    if (this.rt) { this.rt.dispose(); this.rt.depthTexture?.dispose(); }
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.quality.antialias ? 4 : 0, resolveDepthBuffer: false });
    if (this.reversed) {
      rt.depthTexture = new THREE.DepthTexture(w, h);
      rt.depthTexture.type = THREE.FloatType;
    }
    this.rt = rt;
    this.rtAA = this.quality.antialias;
  }

  setupControls() {
    const o = new OrbitControls(this.camera, this.renderer.domElement);
    o.enableDamping = true;
    o.dampingFactor = 0.08;
    o.screenSpacePanning = false;
    o.maxPolarAngle = 88 * DEG;
    o.minDistance = 3;
    o.maxDistance = 70000;
    o.zoomToCursor = true;
    o.addEventListener('start', () => { this.anim = null; if (this.mode === 'seguir') this.follow.user = true; });
    this.orbit = o;
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    const W = Math.floor(w * pr), H = Math.floor(h * pr);
    if (!this.rt || this.rtAA !== this.quality.antialias) this.makeTarget(W, H); else this.rt.setSize(W, H);
    this.bloom.setSize(W, H);
    this.labels?.setSize(w, h);
  }

  applyQuality(q) {
    const prev = this.quality;
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.landmarks.quality = q;
    this.sky.setFogDensity(this.fogFor(q));
    this.mundo.setQuality(q);
    this.bloom.enabled = q.bloom && this.night > 0.05;
    if (prev.antialias !== q.antialias || prev.pixelRatio !== q.pixelRatio) this.resize();
  }

  // hora local (0..24) e dia do ano; o céu é recalculado no máximo ~8 vezes por segundo
  setTime(h, doy = this.doy, force = false) {
    const now = performance.now();
    const dh = Math.abs(h - this.hours);
    if (!force && (dh < 1 / 30 || (now - this.skyT < 120 && dh < 3)) && doy === this.doy) return;
    this.skyT = now;
    this.hours = h;
    this.doy = doy;
    const night = this.sky.setTime(h, doy);
    this.night = night;
    const g = night * this.sky.emissiveGain;
    this.uniforms.uNight.value = g;
    this.landmarks?.setNight(g);
    this.kits?.props.setNight(g);
    this.renderer.toneMappingExposure = this.sky.exposure;
    this.bloom.threshold = 0.9 * (0.6 / this.sky.exposure);
    this.bloom.enabled = this.quality.bloom && night > 0.05;
    for (const fn of this.nightHooks || []) fn(g, night);
  }

  onNight(fn) { (this.nightHooks ||= []).push(fn); }

  // ---------------------------------------------------------------- câmeras
  ground(x, y) { return this.terreno.height(x, y); }

  // vista orbital centrada em (x, y) do mapa local; az em graus (0 = câmera ao norte olhando para o sul)
  lookAt(x, y, { dist = 600, az = 200, el = 32, instant = false, dur = 2 } = {}) {
    this.setMode('orbita');
    const g = this.ground(x, y);
    const tgt = new THREE.Vector3(x, g + 2, -y);
    const a = az * DEG, e = el * DEG;
    const pos = new THREE.Vector3(x + Math.sin(a) * Math.cos(e) * dist, g + Math.sin(e) * dist, -y - Math.cos(a) * Math.cos(e) * dist);
    pos.y = Math.max(pos.y, this.ground(pos.x, -pos.z) + 3);
    this.animateTo(pos, tgt, instant ? 0 : dur);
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
    this.anim = { from, fromT, to: pos.clone(), toT: target.clone(), t0: performance.now(),
      dur: dur * 1000 * clamp(0.6 + hd / 8000, 0.6, 1.8), arc: Math.min(2500, hd * 0.2) };
  }

  setMode(m) {
    if (m === this.mode) return;
    this.mode = m;
    this.orbit.enabled = m === 'orbita' || m === 'seguir';
    if (m !== 'seguir') this.follow = null;
    if (m !== 'cinema') this.cine = null;
    if (m === 'orbita') { this.orbit.update(); }
    for (const fn of this.modeHooks || []) fn(m);
  }

  onMode(fn) { (this.modeHooks ||= []).push(fn); }

  // segue um alvo que devolve {x, y, z?, dx, dy} (mapa local); a órbita continua livre em volta dele
  seguir(getter, { dist = 45, el = 22, label = '' } = {}) {
    const p = getter();
    if (!p) return false;
    this.setMode('seguir');
    this.follow = { getter, label, user: false, last: null };
    const g = p.z ?? this.ground(p.x, p.y);
    const tgt = new THREE.Vector3(p.x, g + 1.5, -p.y);
    const back = new THREE.Vector3(-(p.dx || 0), 0, (p.dy || 1)).normalize();
    const pos = tgt.clone().addScaledVector(back, dist * Math.cos(el * DEG));
    pos.y = tgt.y + dist * Math.sin(el * DEG);
    this.animateTo(pos, tgt, 1.6);
    return true;
  }

  // cinema: lista de tomadas {dur, from: fn()->[pos, tgt], to: fn()->[pos, tgt]} (coordenadas three)
  cinema(shots, { loop = true } = {}) {
    this.setMode('cinema');
    this.cine = { shots, i: 0, t0: performance.now(), loop };
  }

  // ---------------------------------------------------------------- ciclo
  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      try { this.frame(now); } catch (e) { console.error(e); }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  frame(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const cam = this.camera;
    this.renderer.info.reset();
    for (const fn of this.hooks) fn(dt, now);
    if (this.anim) {
      const a = this.anim;
      const t = clamp((now - a.t0) / a.dur, 0, 1);
      const e = ease(t);
      cam.position.lerpVectors(a.from, a.to, e);
      cam.position.y += Math.sin(Math.PI * t) * a.arc;
      this.orbit.target.lerpVectors(a.fromT, a.toT, e);
      cam.lookAt(this.orbit.target);
      if (t >= 1) { this.anim = null; this.orbit.update(); if (this.follow) this.follow.last = null; }
    } else if (this.mode === 'orbita') {
      this.orbit.update();
    } else if (this.mode === 'seguir' && this.follow) {
      const p = this.follow.getter();
      if (p) {
        const g = p.z ?? this.ground(p.x, p.y);
        const tgt = new THREE.Vector3(p.x, g + 1.5, -p.y);
        const last = this.follow.last || this.orbit.target.clone();
        const delta = tgt.clone().sub(last);
        // move câmera e alvo juntos (a órbita do usuário em volta do alvo é preservada)
        if (delta.lengthSq() < 4e6) { cam.position.add(delta); this.orbit.target.add(delta); }
        else { this.orbit.target.copy(tgt); }
        this.follow.last = tgt;
      }
      this.orbit.update();
    } else if (this.mode === 'cinema' && this.cine) {
      this.stepCinema(now);
    }
    // nunca abaixo do chão
    const g = this.ground(cam.position.x, -cam.position.z);
    if (cam.position.y < g + 1.0) cam.position.y = g + 1.0;
    const hag = cam.position.y - g;
    const near = this.reversed ? clamp(hag * 0.05, 0.12, 6) : clamp(hag * 0.1, 0.25, 60);
    if (Math.abs(near - cam.near) / cam.near > 0.15) { cam.near = near; cam.updateProjectionMatrix(); }
    // névoa: a bruma fica nas camadas baixas; vista do alto (panorama da rota) ela quase some
    const fogK = clamp(1800 / (hag + 1800), 0.06, 1);
    this.scene.fog.density = this.sky.fogDensity * (1 - 0.35 * this.night) * fogK;
    const focus = this.mode === 'caminhante' && this.focusPoint ? this.focusPoint : this.orbit.target;
    this.mundo.update(cam.position.x, -cam.position.z, hag, now, this.anim ? 3 : 5);
    this.landmarks.update(cam);
    const dist = cam.position.distanceTo(focus);
    const q = this.quality;
    const range = this.mode === 'caminhante' ? q.shadowRange * 0.45 : clamp(dist * 0.85, q.shadowRange * 0.3, q.shadowRange * 3);
    this.sky.updateShadow(focus, range, q.shadowMap);
    this.sky.followCamera(cam);
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.render(this.scene, cam);
    if (this.bloom.enabled) this.bloom.render(r, null, this.rt, dt, false);
    this.output.render(r, null, this.rt);
    r.setRenderTarget(null);
    this.labels.render(this.labelScene, cam);
    this.frames++;
    if (now - this.fpsT > 500) {
      this.fps = (this.frames * 1000) / (now - this.fpsT);
      this.frames = 0;
      this.fpsT = now;
    }
  }

  stepCinema(now) {
    const c = this.cine;
    const shot = c.shots[c.i];
    if (!shot) return;
    const t = clamp((now - c.t0) / (shot.dur * 1000), 0, 1);
    const e = shot.linear ? t : ease(t);
    const [p0, t0] = shot.from();
    const [p1, t1] = shot.to ? shot.to() : [p0, t0];
    this.camera.position.lerpVectors(p0, p1, e);
    this.orbit.target.lerpVectors(t0, t1, e);
    this.camera.lookAt(this.orbit.target);
    if (t >= 1) {
      c.i++;
      c.t0 = now;
      if (c.i >= c.shots.length) { if (c.loop) c.i = 0; else { c.i = c.shots.length - 1; c.t0 = now - shot.dur * 1000; } }
    }
  }

  stats() {
    const i = this.renderer.info;
    const w = this.mundo.info();
    return `${Math.round(this.fps)} fps · ${i.render.calls} chamadas · ${Math.round(i.render.triangles / 1000)} mil triângulos · ` +
      `${w.buildings.toLocaleString('pt-BR')} prédios · ${w.trees.toLocaleString('pt-BR')} árvores`;
  }
}
