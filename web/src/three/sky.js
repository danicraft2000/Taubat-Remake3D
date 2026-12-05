// Céu físico (Preetham) renderizado num cubemap: fundo da cena, iluminação ambiente (PMREM) e cor da
// névoa amostrada no horizonte. Sol pela hora e pelo dia do ano em Taubaté; à noite, lua e estrelas.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

const LAT = -23.03, LON = -45.56, TZ = -3;
const DEG = Math.PI / 180;

export function dayOfYear(d = new Date()) {
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
}

// direção do sol (Leste, Norte, Cima) para a hora local (UTC-3) e o dia do ano
export function sunENU(hours, doy) {
  const decl = 23.44 * DEG * Math.sin((2 * Math.PI / 365) * (doy - 81));
  const B = (2 * Math.PI * (doy - 81)) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // minutos
  const solar = hours + (4 * (LON - 15 * TZ) + eot) / 60;
  const H = (solar - 12) * 15 * DEG;
  const phi = LAT * DEG;
  const e = -Math.cos(decl) * Math.sin(H);
  const n = Math.cos(phi) * Math.sin(decl) - Math.sin(phi) * Math.cos(decl) * Math.cos(H);
  const u = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  return new THREE.Vector3(e, n, u).normalize();
}

const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

export class SkySystem {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.skyScene = new THREE.Scene();
    this.sky = new Sky();
    this.sky.scale.setScalar(1000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 5.5;
    u.rayleigh.value = 1.4;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.82;
    u.cloudCoverage.value = 0.34;
    u.cloudDensity.value = 0.55;
    u.cloudElevation.value = 0.55;
    u.time.value = 2600;
    this.skyScene.add(this.sky);
    // fundo (com disco solar) e cubemap da iluminação ambiente (sem o disco: o sol já é a luz direcional)
    this.cubeRT = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter });
    this.cubeCam = new THREE.CubeCamera(1, 2000, this.cubeRT);
    this.envCube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    this.envCam = new THREE.CubeCamera(1, 2000, this.envCube);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    this.envSky.material.uniforms = this.sky.material.uniforms;
    this.envSky.material.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );',
        'float lumE = dot( texColor, vec3( 0.2126, 0.7152, 0.0722 ) );\ngl_FragColor = vec4( mix( vec3( lumE ), texColor, 0.45 ), 1.0 );');
    };
    this.envSky.material.customProgramCacheKey = () => 'sky-dessaturado';
    this.envScene.add(this.envSky);
    // escalas: o céu do modelo é ~3-7x mais forte que a luz do sol da cena; ambos são trazidos à proporção
    // de um dia claro (sol ~4x o céu difuso) e a exposição se ajusta à hora (como uma câmera)
    this.SKY_K = 0.2;
    this.SUN_I = 8.0;
    this.exposure = 0.3;
    this.emissiveGain = 1;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    scene.background = this.cubeRT.texture;
    // luzes
    this.light = new THREE.DirectionalLight(0xffffff, 3);
    this.light.castShadow = true;
    this.light.shadow.bias = -0.0002;
    this.light.shadow.normalBias = 0.35;
    scene.add(this.light);
    scene.add(this.light.target);
    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x6d6252, 0.35);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xbfcad6, 0.00016);
    this.stars = makeStars();
    scene.add(this.stars);
    this.sunDir = new THREE.Vector3(0, 1, 0); // mundo three (x leste, y cima, z sul)
    this.lightDir = new THREE.Vector3(0, 1, 0);
    this.night = 0;
    this.fogDensity = 0.00016;
  }

  setFogDensity(d) { this.fogDensity = d; this.scene.fog.density = d * (1 - 0.35 * this.night); }

  // hora local (0..24); devolve o fator noturno (0 dia, 1 noite)
  setTime(hours, doy = dayOfYear()) {
    const s = sunENU(hours, doy);
    this.sunENU = s;
    this.elev = Math.asin(s.z) / DEG;
    this.sunDir.set(s.x, s.z, -s.y);
    this.night = smooth(3, -7, this.elev);
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    this.renderSky();
    // luz direcional: sol de dia, lua (alta, a noroeste) à noite
    const moon = new THREE.Vector3(-0.45, 0.75, -0.35).normalize();
    const day = 1 - this.night;
    if (this.elev > -3) this.lightDir.copy(this.sunDir); else this.lightDir.copy(moon);
    const low = smooth(25, 2, this.elev); // sol baixo: luz mais quente e fraca
    const sunCol = new THREE.Color().setRGB(1.0, 0.96 - 0.22 * low, 0.9 - 0.42 * low);
    const sunI = this.SUN_I * smooth(-3, 6, this.elev) * (1 - 0.45 * low);
    if (this.elev > -3) {
      this.light.color.copy(sunCol);
      this.light.intensity = sunI;
    } else {
      this.light.color.setRGB(0.62, 0.72, 1.0);
      this.light.intensity = 0.3 * this.night;
    }
    const moonAmb = 0.2 * this.night;
    this.hemi.intensity = moonAmb;
    this.hemi.color.setRGB(0.45, 0.55, 0.85);
    this.hemi.groundColor.setRGB(0.12, 0.11, 0.1);
    this.scene.environmentIntensity = this.SKY_K;
    this.scene.backgroundIntensity = this.SKY_K;
    // exposição: brilho esperado de uma superfície branca (média entre chão e fachada) -> ~0,8 na tela
    const Esky = this.skyIrradianceLum() * this.SKY_K;
    const sinE = Math.max(0, s.z), cosE = Math.sqrt(1 - sinE * sinE);
    const key = (sunI * (0.5 * sinE + 0.3 * cosE) + Esky + (0.3 * this.night * 0.6 + moonAmb)) / Math.PI;
    this.exposure = Math.min(3.0, Math.max(0.12, 0.66 / Math.max(key, 1e-4)));
    this.emissiveGain = Math.min(1, Math.max(0.12, 0.6 / this.exposure));
    this.stars.material.opacity = this.night * this.night;
    this.stars.visible = this.night > 0.02;
    this.scene.fog.density = this.fogDensity * (1 - 0.35 * this.night);
    return this.night;
  }

  renderSky() {
    const r = this.renderer;
    const u = this.sky.material.uniforms;
    u.showSunDisc.value = 1;
    this.cubeCam.update(r, this.skyScene);
    u.showSunDisc.value = 0;
    this.envCam.update(r, this.envScene);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromCubemap(this.envCube.texture);
    this.scene.environment = this.envRT.texture;
    // névoa = cor média do céu logo acima do horizonte (mesma fórmula do shader, avaliada em JS)
    const sum = [0, 0, 0];
    const d = new THREE.Vector3();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      d.set(Math.cos(a), 0.03, Math.sin(a)).normalize();
      const c = skyRadiance(d, this.sunDir, u);
      sum[0] += c[0] / 8; sum[1] += c[1] / 8; sum[2] += c[2] / 8;
    }
    const c = this.scene.fog.color;
    const k = this.SKY_K;
    c.setRGB(Math.max(sum[0] * k, 0.0012), Math.max(sum[1] * k, 0.0016), Math.max(sum[2] * k, 0.0028));
  }

  skyIrradianceLum() {
    const u = this.sky.material.uniforms;
    const d = new THREE.Vector3();
    let E = 0, n = 0;
    for (let i = 0; i < 24; i++) {
      for (let j = 0; j < 8; j++) {
        const az = ((i + 0.5) / 24) * Math.PI * 2, z = (j + 0.5) / 8;
        const c = Math.sqrt(1 - z * z);
        d.set(Math.cos(az) * c, z, Math.sin(az) * c);
        const L = skyRadiance(d, this.sunDir, u);
        E += (0.2126 * L[0] + 0.7152 * L[1] + 0.0722 * L[2]) * z;
        n++;
      }
    }
    return (E / n) * 2 * Math.PI;
  }

  // sombra acompanha o ponto de interesse (com encaixe no texel para não "tremer")
  updateShadow(focus, range, mapSize) {
    const L = this.light;
    const cam = L.shadow.camera;
    if (L.shadow.mapSize.x !== mapSize) {
      L.shadow.mapSize.set(mapSize, mapSize);
      if (L.shadow.map) { L.shadow.map.dispose(); L.shadow.map = null; }
    }
    if (cam.right !== range) {
      cam.left = -range; cam.right = range; cam.top = range; cam.bottom = -range;
      cam.near = 1; cam.far = 6000;
      cam.updateProjectionMatrix();
    }
    const dir = this.lightDir;
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    const texel = (2 * range) / mapSize;
    const a = Math.round(focus.dot(right) / texel) * texel;
    const b = Math.round(focus.dot(up) / texel) * texel;
    const c = focus.dot(dir);
    const f = right.multiplyScalar(a).add(up.multiplyScalar(b)).add(dir.clone().multiplyScalar(c));
    L.target.position.copy(f);
    L.position.copy(f).addScaledVector(dir, 2500);
    L.target.updateMatrixWorld();
  }

  followCamera(camera) {
    this.stars.position.copy(camera.position);
  }
}

function makeStars() {
  const n = 2600;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < n; i++) {
    const z = rnd() * 1.05 - 0.05;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const R = 30000;
    pos[i * 3] = Math.cos(a) * r * R; pos[i * 3 + 1] = z * R; pos[i * 3 + 2] = Math.sin(a) * r * R;
    const b = 0.35 + 0.65 * Math.pow(rnd(), 3);
    const t = rnd();
    col[i * 3] = b * (0.85 + 0.15 * t); col[i * 3 + 1] = b * 0.9; col[i * 3 + 2] = b * (1.0 - 0.1 * t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true,
    opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = -1;
  p.name = 'estrelas';
  return p;
}

// Radiância do céu (porta em JS do shader Sky do three.js, sem nuvens nem disco solar)
const TOTAL_RAYLEIGH = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE_CONST = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
function skyRadiance(dir, sunDir, u) {
  const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
  const sun = sunDir.clone().normalize();
  const sunE = 1000 * Math.max(0, 1 - Math.exp(-((1.6110731556870734 - Math.acos(clamp(sun.y, -1, 1))) / 1.5)));
  const sunfade = 1 - clamp(1 - Math.exp(sun.y / 450000), 0, 1);
  const rc = u.rayleigh.value - (1 - sunfade);
  const cm = 0.2 * u.turbidity.value * 10e-18;
  const zen = Math.acos(Math.max(0, dir.y));
  const inv = 1 / (Math.cos(zen) + 0.15 * Math.pow(93.885 - (zen * 180) / Math.PI, -1.253));
  const cosT = dir.dot(sun);
  const rPhase = 0.05968310365946075 * (1 + Math.pow(cosT * 0.5 + 0.5, 2));
  const g = u.mieDirectionalG.value, g2 = g * g;
  const mPhase = 0.07957747154594767 * ((1 - g2) / Math.pow(1 - 2 * g * cosT + g2, 1.5));
  const mixK = clamp(Math.pow(1 - sun.y, 5), 0, 1);
  const base = [0, 0.0003, 0.00075];
  return [0, 1, 2].map((i) => {
    const bR = TOTAL_RAYLEIGH[i] * rc, bM = 0.434 * cm * MIE_CONST[i] * u.mieCoefficient.value;
    const fex = Math.exp(-(bR * 8.4e3 * inv + bM * 1.25e3 * inv));
    const ratio = (bR * rPhase + bM * mPhase) / (bR + bM);
    let lin = Math.pow(sunE * ratio * (1 - fex), 1.5);
    lin *= 1 + (Math.pow(sunE * ratio * fex, 0.5) - 1) * mixK;
    return (lin + 0.1 * fex) * 0.04 + base[i];
  });
}
