// Monumentos: glTF com dois níveis de detalhe (LOD1 carregado para todos; LOD0 sob demanda, perto da
// câmera), texturas compartilhadas entre arquivos e materiais noturnos (vitrais, letreiros, relógio).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { baixarBinario } from '../core/binario.js';

// Plugin do GLTFLoader: uma única textura (GPU) por imagem, reaproveitada por todos os modelos.
class SharedTextures {
  constructor(parser, cache, loader, aniso) {
    this.parser = parser;
    this.name = 'TAUBATE_shared_textures';
    this.cache = cache;
    this.loader = loader;
    this.aniso = aniso;
  }

  loadTexture(index) {
    const json = this.parser.json;
    const def = json.textures[index];
    const img = json.images[def.source];
    if (!img || !img.uri) return null;
    const url = new URL(img.uri, new URL(this.parser.options.path, location.href)).href;
    if (!this.cache.has(url)) {
      this.cache.set(url, this.loader.loadAsync(url).then((t) => {
        t.flipY = false;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = this.aniso;
        t.name = img.name || url;
        return t;
      }));
    }
    return this.cache.get(url);
  }
}

export class Landmarks {
  constructor(scene, data, renderer, quality) {
    this.scene = scene;
    this.quality = quality;
    this.items = [];
    this.night = 0;
    this.nightMats = new Set();
    const cache = new Map();
    const tl = new THREE.TextureLoader();
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.loader.register((parser) => new SharedTextures(parser, cache, tl, aniso));
    this.group = new THREE.Group();
    this.group.name = 'monumentos';
    scene.add(this.group);
    const add = (r, kind) => {
      if (!r.modelo) return;
      const g = new THREE.Group();
      g.name = r.id;
      g.position.set(r.modelo.x ?? r.x, r.modelo.alt ?? r.alt, -(r.modelo.y ?? r.y));
      g.userData = { id: r.id, kind };
      const bb = r.modelo.bbox || [[-10, -10, 0], [10, 10, 10]];
      const size = Math.hypot(bb[1][0] - bb[0][0], bb[1][1] - bb[0][1], bb[1][2] - bb[0][2]);
      const center = new THREE.Vector3((bb[0][0] + bb[1][0]) / 2, (bb[0][2] + bb[1][2]) / 2, -(bb[0][1] + bb[1][1]) / 2);
      this.group.add(g);
      this.items.push({ ref: r, kind, group: g, size, center, top: bb[1][2], lod0: null, lod1: null, loading0: false,
        file0: r.modelo.arquivo, file1: r.modelo.arquivo_lod1 || null });
    };
    data.referencias.forEach((r) => add(r, 'monumento'));
    data.torres.forEach((t) => add(t, 'torre'));
  }

  prepare(root) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.userData && m.userData.noturno) {
          if (m.userData.baseEmissive === undefined) m.userData.baseEmissive = 1.0;
          m.emissiveIntensity = this.night * 2.5;
          this.nightMats.add(m);
        }
        if (/vidro/.test(m.name)) { m.envMapIntensity = 1.4; }
      }
    });
    return root;
  }

  async load(file) {
    // .glb.json: o GLB em base64 dentro de um JSON (hospedagens que só servem texto); texturas continuam externas
    const gltf = /\.json$/i.test(file)
      ? await this.loader.parseAsync(await baixarBinario(file), file.slice(0, file.lastIndexOf('/') + 1))
      : await this.loader.loadAsync(file);
    return this.prepare(gltf.scene);
  }

  // carrega o nível leve de todos os monumentos (progresso: 0..1)
  async loadInitial(onProgress) {
    let done = 0;
    const jobs = this.items.map(async (it) => {
      try {
        const f = it.file1 || it.file0;
        const root = await this.load(f);
        if (it.file1) it.lod1 = root; else { it.lod0 = root; it.only = true; }
        it.group.add(root);
      } catch (e) {
        console.warn('falha ao carregar', it.ref.id, e);
      }
      onProgress && onProgress(++done / this.items.length);
    });
    await Promise.all(jobs);
  }

  update(camera) {
    const cam = camera.position;
    const v = new THREE.Vector3();
    for (const it of this.items) {
      if (it.only) continue;
      v.copy(it.center).add(it.group.position);
      const d = v.distanceTo(cam);
      const near = d < this.quality.landmarkDetail + it.size * 1.2;
      if (near && !it.lod0 && !it.loading0) {
        it.loading0 = true;
        this.load(it.file0).then((root) => {
          it.lod0 = root;
          root.visible = false;
          it.group.add(root);
        }).catch((e) => console.warn(e)).finally(() => { it.loading0 = false; });
      }
      const show0 = !!it.lod0 && d < this.quality.landmarkDetail + it.size * 1.5;
      if (it.lod0) it.lod0.visible = show0;
      if (it.lod1) it.lod1.visible = !show0;
    }
  }

  setNight(f) {
    this.night = f;
    for (const m of this.nightMats) m.emissiveIntensity = f * 2.5;
  }

  byId(id) {
    return this.items.find((it) => it.ref.id === id);
  }

  pickables() {
    return this.group;
  }
}
