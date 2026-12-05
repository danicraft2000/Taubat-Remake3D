// Terreno (grade DEM de 10 m), relevo distante (grade de 250 m) e nivelamento sob monumentos pequenos.
import * as THREE from 'three';

const CHUNK = 50; // células por trecho (500 m)
const SKIRT = 25; // saia vertical (m) para esconder frestas entre níveis de detalhe

// Amostrador de altura (usado também no worker que gera os edifícios): grade fina de 10 m e grade de 250 m.
export class TerrainSampler {
  constructor(d) {
    Object.assign(this, { x0: d.x0, y0: d.y0, res: d.res, w: d.w, h: d.h, hgt: d.hgt, hres: d.hres, hn: d.hn, hx0: d.hx0, hz: d.hz });
  }

  data() {
    const { x0, y0, res, w, h, hgt, hres, hn, hx0, hz } = this;
    return { x0, y0, res, w, h, hgt, hres, hn, hx0, hz };
  }

  H(i, j) {
    i = Math.min(Math.max(i, 0), this.w - 1);
    j = Math.min(Math.max(j, 0), this.h - 1);
    return this.hgt[j * this.w + i];
  }

  // Altura no ponto (x, y) local, com a mesma triangulação da malha (diagonal (i,j)-(i+1,j+1)).
  height(x, y) {
    const fx = (x - this.x0) / this.res;
    const fy = (y - this.y0) / this.res;
    if (fx < 0 || fy < 0 || fx > this.w - 1 || fy > this.h - 1) return this.horizonHeight(x, y);
    const i = Math.min(Math.floor(fx), this.w - 2);
    const j = Math.min(Math.floor(fy), this.h - 2);
    const u = fx - i;
    const v = fy - j;
    const a = this.H(i, j), b = this.H(i + 1, j), c = this.H(i, j + 1), d = this.H(i + 1, j + 1);
    return u >= v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u;
  }

  horizonHeight(x, y) {
    const fx = (x - this.hx0) / this.hres;
    const fy = (y - this.hx0) / this.hres;
    const n = this.hn;
    const i = Math.min(Math.max(Math.floor(fx), 0), n - 2);
    const j = Math.min(Math.max(Math.floor(fy), 0), n - 2);
    const u = Math.min(Math.max(fx - i, 0), 1);
    const v = Math.min(Math.max(fy - j, 0), 1);
    const z = this.hz;
    return (z[j * n + i] * (1 - u) + z[j * n + i + 1] * u) * (1 - v) + (z[(j + 1) * n + i] * (1 - u) + z[(j + 1) * n + i + 1] * u) * v;
  }

  inside(x, y) {
    return x >= this.x0 && y >= this.y0 && x <= this.x0 + (this.w - 1) * this.res && y <= this.y0 + (this.h - 1) * this.res;
  }
}

export class Terrain extends TerrainSampler {
  constructor(manifest, terrainBuf, horizonBuf) {
    const t = manifest.terreno;
    const u16 = new Uint16Array(terrainBuf);
    const hgt = new Float32Array(u16.length);
    for (let i = 0; i < u16.length; i++) hgt[i] = t.base + u16[i] * t.escala;
    const hz = manifest.horizonte;
    const h16 = new Uint16Array(horizonBuf);
    const hzv = new Float32Array(h16.length);
    for (let i = 0; i < h16.length; i++) hzv[i] = hz.base + h16[i] * hz.escala;
    super({ x0: t.x0, y0: t.y0, res: t.res, w: t.w, h: t.h, hgt, hres: hz.res, hn: hz.n, hx0: (-(hz.n - 1) / 2) * hz.res, hz: hzv });
    this.cx = (this.w - 1) / CHUNK;
    this.cy = (this.h - 1) / CHUNK;
    this.ground = manifest.chao; // enquadramento da textura ground.jpg
  }

  // Nivela o terreno na cota "alt" dentro do contorno (+ margem), com transição suave até "outer" metros.
  flattenPolygon(ring, alt, inner = 3, outer = 15) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const i0 = Math.max(0, Math.floor((x0 - outer - this.x0) / this.res));
    const i1 = Math.min(this.w - 1, Math.ceil((x1 + outer - this.x0) / this.res));
    const j0 = Math.max(0, Math.floor((y0 - outer - this.y0) / this.res));
    const j1 = Math.min(this.h - 1, Math.ceil((y1 + outer - this.y0) / this.res));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = this.x0 + i * this.res, y = this.y0 + j * this.res;
        const d = signedDistance(x, y, ring);
        const k = j * this.w + i;
        if (d <= inner) this.hgt[k] = alt;
        else if (d < outer) {
          const t = (d - inner) / (outer - inner);
          const s = t * t * (3 - 2 * t);
          this.hgt[k] = alt * (1 - s) + this.hgt[k] * s;
        }
      }
    }
  }

  chunkBounds(ci, cj) {
    const x = this.x0 + ci * CHUNK * this.res, y = this.y0 + cj * CHUNK * this.res;
    return [x, y, x + CHUNK * this.res, y + CHUNK * this.res];
  }

  // Malha de um trecho (ci, cj) com passo "step" células; UV = coordenadas da textura ground.jpg
  chunkGeometry(ci, cj, step) {
    const i0 = ci * CHUNK, j0 = cj * CHUNK;
    const n = CHUNK / step + 1;
    const g = this.ground;
    const gw = g.x1 - g.x0, gh = g.y1 - g.y0;
    const nv = n * n + 4 * n;
    const pos = new Float32Array(nv * 3);
    const nor = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2);
    const idx = [];
    const put = (k, i, j, dz) => {
      const x = this.x0 + i * this.res, y = this.y0 + j * this.res;
      const z = this.H(i, j) + dz;
      pos[k * 3] = x; pos[k * 3 + 1] = z; pos[k * 3 + 2] = -y;
      // normal por diferenças centrais
      const dx = (this.H(i + 1, j) - this.H(i - 1, j)) / (2 * this.res);
      const dy = (this.H(i, j + 1) - this.H(i, j - 1)) / (2 * this.res);
      const l = Math.hypot(dx, dy, 1);
      nor[k * 3] = -dx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = dy / l;
      uv[k * 2] = (x - g.x0) / gw; uv[k * 2 + 1] = (y - g.y0) / gh;
    };
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) put(b * n + a, i0 + a * step, j0 + b * step, 0);
    for (let b = 0; b < n - 1; b++) {
      for (let a = 0; a < n - 1; a++) {
        const p = b * n + a, q = p + 1, r = p + n, s = r + 1; // p=(i,j) q=(i+1,j) r=(i,j+1) s=(i+1,j+1)
        idx.push(p, q, s, p, s, r);
      }
    }
    // saias nas quatro bordas
    let k = n * n;
    const edges = [
      [...Array(n).keys()].map((a) => [a, 0]),
      [...Array(n).keys()].map((b) => [n - 1, b]),
      [...Array(n).keys()].map((a) => [n - 1 - a, n - 1]),
      [...Array(n).keys()].map((b) => [0, n - 1 - b]),
    ];
    for (const e of edges) {
      const base = k;
      for (const [a, b] of e) put(k++, i0 + a * step, j0 + b * step, -SKIRT);
      for (let m = 0; m < n - 1; m++) {
        const ta = e[m][1] * n + e[m][0], tb = e[m + 1][1] * n + e[m + 1][0];
        idx.push(ta, base + m, base + m + 1, ta, base + m + 1, tb);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }

  // Relevo distante: anel da grade de 250 m fora da área da grade de 10 m
  horizonGeometry() {
    const n = this.hn, r = this.hres, x0 = this.hx0;
    const pos = new Float32Array(n * n * 3);
    const col = new Float32Array(n * n * 3);
    const c0 = new THREE.Color(0x5b6b3a), c1 = new THREE.Color(0x3f5a2c), c2 = new THREE.Color(0x7a7a6a);
    const tmp = new THREE.Color();
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const x = x0 + i * r, y = x0 + j * r;
        const z = this.hz[k] - 3.0;
        pos[k * 3] = x; pos[k * 3 + 1] = z; pos[k * 3 + 2] = -y;
        const t = Math.min(Math.max((this.hz[k] - 560) / 900, 0), 1);
        tmp.copy(c0).lerp(c1, Math.min(1, t * 1.6));
        if (t > 0.75) tmp.lerp(c2, (t - 0.75) * 2);
        col[k * 3] = tmp.r; col[k * 3 + 1] = tmp.g; col[k * 3 + 2] = tmp.b;
      }
    }
    const m = 300; // sobreposição com a grade fina
    const ax = this.x0 + m, ay = this.y0 + m;
    const bx = this.x0 + (this.w - 1) * this.res - m, by = this.y0 + (this.h - 1) * this.res - m;
    const inner = (i, j) => {
      const x = x0 + i * r, y = x0 + j * r;
      return x > ax && x < bx && y > ay && y < by;
    };
    const idx = [];
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        if (inner(i, j) && inner(i + 1, j) && inner(i, j + 1) && inner(i + 1, j + 1)) continue;
        const p = j * n + i, q = p + 1, rr = p + n, s = rr + 1;
        idx.push(p, q, s, p, s, rr);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
}

export function signedDistance(x, y, ring) {
  let inside = false;
  let best = Infinity;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const [xa, ya] = ring[a], [xb, yb] = ring[b];
    if ((ya > y) !== (yb > y) && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside;
    const dx = xb - xa, dy = yb - ya;
    const l2 = dx * dx + dy * dy || 1e-9;
    let t = ((x - xa) * dx + (y - ya) * dy) / l2;
    t = Math.min(Math.max(t, 0), 1);
    best = Math.min(best, Math.hypot(x - (xa + t * dx), y - (ya + t * dy)));
  }
  return inside ? -best : best;
}

export const TERRAIN_CHUNK = CHUNK;
