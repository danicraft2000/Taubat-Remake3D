// Dados da Caminhada Center Vale: rota real (polilinha com distância acumulada, altitude e vias), paradas,
// relevo do corredor (grade de 10 m por tile de 500 m) e regional (250 m, serras no horizonte).
// Sem dependência de WebGL: o mesmo código roda no worker que gera prédios e pinta o chão.
import { baixarBinario } from '../core/binario.js';

export class Rota {
  constructor(r) {
    const p = r.rota.pontos;
    this.n = p.length;
    this.x = Float64Array.from(p, (q) => q[0]);
    this.y = Float64Array.from(p, (q) => q[1]);
    this.s = Float64Array.from(r.rota.s);
    this.alt = Float32Array.from(r.rota.alt);
    this.L = this.s[this.n - 1];
    this.vias = r.rota.vias || [];
    this.paradas = r.paradas || [];
    this.passagens = r.passagens || [];
    // largura da via (m) a cada 10 m de rota, pela classe OSM do trecho (sem dado: a mais próxima até 150 m)
    const W = { motorway: 11, trunk: 11, primary: 12, secondary: 10, tertiary: 8.5, residential: 7, unclassified: 6.5,
      living_street: 5.5, service: 4.5, pedestrian: 6, footway: 2.2, path: 1.6, cycleway: 2.5, steps: 2, track: 3.5 };
    const n10 = Math.ceil(this.L / 10) + 1;
    this.larg = new Float32Array(n10);
    for (let k = 0; k < n10; k++) {
      const s = k * 10;
      let w = 0, bd = 150;
      for (const v of this.vias) {
        const d = s < v[0] ? v[0] - s : s > v[1] ? s - v[1] : 0;
        if (d < bd || (d === 0 && W[v[3]] > w)) { bd = d; w = W[v[3]] || 9; }
      }
      this.larg[k] = w || 9;
    }
  }

  largura(s) { return this.larg[Math.min(this.larg.length - 1, Math.max(0, Math.round(s / 10)))]; }

  // faixa lateral por onde os caminhantes andam (as tendas ficam na borda direita das vias largas)
  faixa(s) {
    const w = this.largura(s);
    return w >= 7 ? [-w / 2 + 0.6, w / 2 - 3.6] : [-w / 2 - 1.2, w / 2 + 0.6];
  }

  lateralTenda(s) {
    const w = this.largura(s);
    return w >= 7 ? w / 2 - 1.7 : w / 2 + 2.4;
  }

  // índice do trecho [i, i+1] que contém a distância s
  idx(s) {
    const S = this.s;
    if (s <= 0) return 0;
    if (s >= this.L) return this.n - 2;
    let a = 0, b = this.n - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (S[m] <= s) a = m; else b = m;
    }
    return a;
  }

  // ponto na distância s (com deslocamento lateral opcional, + = à direita de quem caminha)
  ponto(s, lat = 0, out = {}) {
    const i = this.idx(s);
    const S = this.s;
    const L = S[i + 1] - S[i] || 1;
    const t = Math.min(1, Math.max(0, (s - S[i]) / L));
    let dx = this.x[i + 1] - this.x[i], dy = this.y[i + 1] - this.y[i];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * t + dy * lat;
    out.y = this.y[i] + (this.y[i + 1] - this.y[i]) * t - dx * lat;
    out.dx = dx; out.dy = dy; out.i = i;
    return out;
  }

  // direção suavizada (média de ±r metros): evita giros bruscos nos vértices
  direcao(s, r = 8, out = {}) {
    const a = this.ponto(Math.max(0, s - r), 0, {});
    const b = this.ponto(Math.min(this.L, s + r), 0, {});
    let dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    out.dx = dx / len; out.dy = dy / len;
    return out;
  }

  altitude(s) {
    const i = this.idx(s);
    const t = Math.min(1, Math.max(0, (s - this.s[i]) / ((this.s[i + 1] - this.s[i]) || 1)));
    return this.alt[i] + (this.alt[i + 1] - this.alt[i]) * t;
  }

  // distância ao longo da rota do ponto mais próximo de (x, y); "perto" restringe a busca a ±janela metros
  projetar(x, y, perto = null, janela = 400) {
    let i0 = 0, i1 = this.n - 2;
    if (perto != null) { i0 = Math.max(0, this.idx(perto - janela)); i1 = Math.min(this.n - 2, this.idx(perto + janela)); }
    let best = 0, bd = Infinity;
    for (let i = i0; i <= i1; i++) {
      const ax = this.x[i], ay = this.y[i];
      const vx = this.x[i + 1] - ax, vy = this.y[i + 1] - ay;
      const L2 = vx * vx + vy * vy || 1;
      const t = Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / L2));
      const px = ax + vx * t - x, py = ay + vy * t - y;
      const d = px * px + py * py;
      if (d < bd) { bd = d; best = this.s[i] + t * (this.s[i + 1] - this.s[i]); }
    }
    return { s: best, d: Math.sqrt(bd) };
  }

  via(s) {
    for (const v of this.vias) if (s >= v[0] - 20 && s <= v[1] + 20 && v[2]) return v[2];
    let best = null, bd = Infinity;
    for (const v of this.vias) {
      if (!v[2]) continue;
      const d = Math.min(Math.abs(s - v[0]), Math.abs(s - v[1]));
      if (d < bd) { bd = d; best = v[2]; }
    }
    return bd < 400 ? best : null;
  }

  // ganho de altitude (subidas) entre s0 e s1
  subida(s0, s1) {
    const a = this.altitude(s0), b = this.altitude(s1);
    return Math.max(0, b - a);
  }
}

// Polilinha genérica com distância acumulada (rota do ônibus de volta)
export class Polilinha {
  constructor(pts) {
    this.n = pts.length;
    this.x = Float64Array.from(pts, (q) => q[0]);
    this.y = Float64Array.from(pts, (q) => q[1]);
    this.s = new Float64Array(this.n);
    for (let i = 1; i < this.n; i++) this.s[i] = this.s[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.y[i] - this.y[i - 1]);
    this.L = this.s[this.n - 1];
  }
}
Polilinha.prototype.idx = Rota.prototype.idx;
Polilinha.prototype.ponto = Rota.prototype.ponto;
Polilinha.prototype.direcao = Rota.prototype.direcao;

// Relevo: tiles de 500 m com grade de 10 m (51x51, bordas compartilhadas) + grade regional de 250 m.
export class Terreno {
  constructor(d) {
    Object.assign(this, d);
  }

  static criar(rj, corrBuf, regBuf) {
    const t = rj.tiles, rel = t.relevo, rg = rj.regional;
    const lista = t.lista;
    let ni = 0, nj = 0;
    for (const [i, j] of lista) { ni = Math.max(ni, i + 1); nj = Math.max(nj, j + 1); }
    const idx = new Int32Array(ni * nj).fill(-1);
    lista.forEach(([i, j], k) => { idx[i * nj + j] = k; });
    const u = new Uint16Array(corrBuf);
    const hgt = new Float32Array(u.length);
    for (let k = 0; k < u.length; k++) hgt[k] = rel.base + u[k] * rel.escala;
    const r16 = new Uint16Array(regBuf);
    const reg = new Float32Array(r16.length);
    for (let k = 0; k < r16.length; k++) reg[k] = rg.base + r16[k] * rg.escala;
    return new Terreno({ tam: t.tam, x0: t.x0, y0: t.y0, res: rel.res, n: rel.n, ni, nj, idx, hgt,
      rx0: rg.x0, ry0: rg.y0, rres: rg.res, rw: rg.w, rh: rg.h, reg });
  }

  data() {
    const { tam, x0, y0, res, n, ni, nj, idx, hgt, rx0, ry0, rres, rw, rh, reg } = this;
    return { tam, x0, y0, res, n, ni, nj, idx, hgt, rx0, ry0, rres, rw, rh, reg };
  }

  tileIndex(i, j) {
    if (i < 0 || j < 0 || i >= this.ni || j >= this.nj) return -1;
    return this.idx[i * this.nj + j];
  }

  height(x, y) {
    const fi = (x - this.x0) / this.tam, fj = (y - this.y0) / this.tam;
    const i = Math.floor(fi), j = Math.floor(fj);
    const k = this.tileIndex(i, j);
    if (k >= 0) {
      const n = this.n;
      const fx = (x - this.x0 - i * this.tam) / this.res, fy = (y - this.y0 - j * this.tam) / this.res;
      const a = Math.min(Math.floor(fx), n - 2), b = Math.min(Math.floor(fy), n - 2);
      const u = fx - a, v = fy - b;
      const o = k * n * n;
      const H = this.hgt;
      const h00 = H[o + b * n + a], h10 = H[o + b * n + a + 1], h01 = H[o + (b + 1) * n + a], h11 = H[o + (b + 1) * n + a + 1];
      // mesma triangulação da malha (diagonal 00-11)
      return u >= v ? h00 + (h10 - h00) * u + (h11 - h10) * v : h00 + (h01 - h00) * v + (h11 - h01) * u;
    }
    return this.regional(x, y);
  }

  regional(x, y) {
    const fx = (x - this.rx0) / this.rres, fy = (y - this.ry0) / this.rres;
    const w = this.rw, h = this.rh;
    const i = Math.min(Math.max(Math.floor(fx), 0), w - 2), j = Math.min(Math.max(Math.floor(fy), 0), h - 2);
    const u = Math.min(Math.max(fx - i, 0), 1), v = Math.min(Math.max(fy - j, 0), 1);
    const R = this.reg;
    return (R[j * w + i] * (1 - u) + R[j * w + i + 1] * u) * (1 - v) + (R[(j + 1) * w + i] * (1 - u) + R[(j + 1) * w + i + 1] * u) * v;
  }

  // grade do tile k (para a malha)
  tileGrid(k) {
    const n = this.n;
    return this.hgt.subarray(k * n * n, (k + 1) * n * n);
  }
}

export async function carregarDados(base = 'caminhada/') {
  const ok = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r; };
  const rj = await (await ok(`${base}rota.json`)).json();
  const [corr, reg, man] = await Promise.all([
    baixarBinario(`${base}${rj.tiles.relevo.arquivo}`),
    baixarBinario(`${base}${rj.regional.arquivo}`),
    ok('world/manifest.json').then((r) => r.json()),
  ]);
  const terreno = Terreno.criar(rj, corr, reg);
  return { rj, rota: new Rota(rj), onibus: new Polilinha(rj.onibus.pontos), terreno, man };
}
