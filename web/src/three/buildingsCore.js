// Núcleo da geração dos edifícios vizinhos (sem WebGL, roda no worker): contornos OSM/Overture ->
// paredes extrudadas com UV por vão (3 m) e pavimento, cor por edifício e telhados (laje, cerâmica, metal).
import { Color, ShapeUtils, Vector2 } from 'three';

// paleta de fachadas comum no Vale do Paraíba (tons claros, pastel e terrosos)
const PALETTE = [0xf2efe6, 0xeee2c4, 0xf1d9a8, 0xe6c99a, 0xd9e2d0, 0xcfdbe4, 0xf0d2c4, 0xe3b9a0,
  0xd8d3c8, 0xc9c2b4, 0xf3e6a6, 0xbfcbb4].map((c) => new Color(c));
const FLOOR_H = 3.0;

function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

class Acc {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.cell = []; }
  v(x, y, z, nx, ny, nz, u, w, col, cell) {
    this.p.push(x, z, -y);
    this.n.push(nx, nz, -ny);
    this.uv.push(u, w);
    if (col) this.c.push(col.r, col.g, col.b);
    if (cell) this.cell.push(cell[0], cell[1]);
  }
}

export function buildTileBuildingArrays(list, ox, oy, terrain) {
  const walls = new Acc(), flat = new Acc(), tiles = new Acc(), metal = new Acc();
  let count = 0;
  for (let bi = 0; bi < list.length; bi++) {
    const [style, hdm, roof, color, flatPts] = list[bi];
    const n = flatPts.length / 2;
    if (n < 3) continue;
    let ring = [];
    for (let k = 0; k < n; k++) ring.push([ox + flatPts[2 * k] / 10, oy + flatPts[2 * k + 1] / 10]);
    let area = 0;
    for (let k = 0; k < n; k++) {
      const [xa, ya] = ring[k], [xb, yb] = ring[(k + 1) % n];
      area += xa * yb - xb * ya;
    }
    if (area < 0) ring.reverse();
    area = Math.abs(area / 2);
    const gz = ring.map(([x, y]) => terrain.height(x, y));
    const zmin = Math.min(...gz), zmax = Math.max(...gz);
    const H = hdm / 10;
    const z0 = zmin;
    const zt = Math.max(zmin + H, zmax + Math.min(H, 2.6));
    const nf = Math.max(1, Math.round(H / FLOOR_H));
    const fh = H / nf;
    const seed = hash(Math.round(ring[0][0] * 10) * 73856093 ^ Math.round(ring[0][1] * 10) * 19349663);
    const col = PALETTE[color % PALETTE.length];
    let cell;
    if (style === 3) cell = [3, seed < 0.5 ? 4 : 5];
    else if (style === 2) cell = [6, 6];
    else if (style === 1) cell = [seed < 0.55 ? 2 : 3, seed < 0.35 ? 0 : seed < 0.7 ? 1 : 4];
    else cell = seed < 0.5 ? [0, 0] : [1, 1];
    for (let k = 0; k < n; k++) {
      const [xa, ya] = ring[k], [xb, yb] = ring[(k + 1) % n];
      const dx = xb - xa, dy = yb - ya;
      const L = Math.hypot(dx, dy);
      if (L < 0.05) continue;
      const nx = dy / L, ny = -dx / L;
      const cells = Math.max(1, Math.round(L / 3.0));
      const c = L < 2.5 ? [7, 7] : cell;
      const zb = z0 - 0.6;
      const vb = (zb - z0) / fh, vt = (zt - z0) / fh;
      walls.v(xa, ya, zb, nx, ny, 0, 0, vb, col, c);
      walls.v(xb, yb, zb, nx, ny, 0, cells, vb, col, c);
      walls.v(xb, yb, zt, nx, ny, 0, cells, vt, col, c);
      walls.v(xa, ya, zb, nx, ny, 0, 0, vb, col, c);
      walls.v(xb, yb, zt, nx, ny, 0, cells, vt, col, c);
      walls.v(xa, ya, zt, nx, ny, 0, 0, vt, col, c);
    }
    if (roof === 1 && area < 600) {
      hipRoof(tiles, ring, zt, 27, 0.45, false, roofTint(seed, 0));
    } else if (roof === 3) {
      hipRoof(metal, ring, zt, 9, 0.35, true, roofTint(seed, 2));
    } else {
      const contour = ring.map(([x, y]) => new Vector2(x, y));
      const tris = ShapeUtils.triangulateShape(contour, []);
      for (const t of tris) {
        const rc = roofTint(seed, 1);
        for (const q of t) flat.v(ring[q][0], ring[q][1], zt, 0, 0, 1, ring[q][0] / 3, ring[q][1] / 3, rc);
      }
      // platibanda: faixa externa de 0,4 m acima da laje (lado de fora apenas)
    }
    count++;
  }
  const parts = [walls, flat, tiles, metal];
  const groups = [];
  let nv = 0;
  parts.forEach((acc, mi) => {
    const n = acc.p.length / 3;
    if (n) { groups.push([nv, n, mi]); nv += n; }
  });
  if (!nv) return null;
  // formatos compactos: normal em bytes com sinal, cor em bytes (28 B por vértice em vez de 46)
  const position = new Float32Array(nv * 3), normal = new Int8Array(nv * 3), uv = new Float32Array(nv * 2);
  const color = new Uint8Array(nv * 3), cell = new Uint8Array(nv * 2);
  let o3 = 0, o2 = 0;
  for (const acc of parts) {
    const n = acc.p.length / 3;
    if (!n) continue;
    position.set(acc.p, o3); uv.set(acc.uv, o2);
    for (let k = 0; k < n * 3; k++) {
      normal[o3 + k] = Math.round(acc.n[k] * 127);
      color[o3 + k] = Math.round(Math.min(1, Math.max(0, acc.c[k])) * 255);
    }
    if (acc.cell.length) cell.set(acc.cell, o2);
    o3 += n * 3; o2 += n * 2;
  }
  return { position, normal, uv, color, cell, groups, count };
}

// Telhado de quatro águas (ou duas, "gable") sobre o retângulo mínimo do contorno
function hipRoof(acc, ring, z, pitchDeg, over, gable, col) {
  const r = minRect(ring);
  const { cx, cy, ux, uy, L, W } = r;
  const vx = -uy, vy = ux;
  const t = Math.tan((pitchDeg * Math.PI) / 180);
  const hl = L / 2 + over, hw = W / 2 + over;
  const ze = z - over * t;
  const zr = z + (W / 2) * t;
  const rl = gable ? hl : Math.max(0, (L - W) / 2);
  const P = (a, b, zz) => [cx + ux * a + vx * b, cy + uy * a + vy * b, zz];
  const e = [P(-hl, -hw, ze), P(hl, -hw, ze), P(hl, hw, ze), P(-hl, hw, ze)];
  const r0 = P(-rl, 0, zr), r1 = P(rl, 0, zr);
  const slope = Math.hypot(hw, zr - ze);
  const face = (pts, uvs) => {
    const [a, b, c] = pts;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = ab[1] * ac[2] - ab[2] * ac[1], ny = ab[2] * ac[0] - ab[0] * ac[2], nz = ab[0] * ac[1] - ab[1] * ac[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    if (nz < 0) { pts = [pts[0], pts[2], pts[1]]; uvs = [uvs[0], uvs[2], uvs[1]]; nx = -nx; ny = -ny; nz = -nz; }
    pts.forEach((p, i) => acc.v(p[0], p[1], p[2], nx, ny, nz, uvs[i][0], uvs[i][1], col));
  };
  const tile = 2.0;
  // águas longas (trapézios -> 2 triângulos cada)
  const q1 = [e[0], e[1], r1, r0], q2 = [e[2], e[3], r0, r1];
  for (const q of [q1, q2]) {
    const uvq = [[-hl / tile, 0], [hl / tile, 0], [rl / tile, slope / tile], [-rl / tile, slope / tile]];
    const uq = q === q2 ? [uvq[0], uvq[1], uvq[2], uvq[3]] : uvq;
    face([q[0], q[1], q[2]], [uq[0], uq[1], uq[2]]);
    face([q[0], q[2], q[3]], [uq[0], uq[2], uq[3]]);
  }
  if (!gable) {
    const s2 = Math.hypot(hl - rl, zr - ze);
    face([e[1], e[2], r1], [[-hw / tile, 0], [hw / tile, 0], [0, s2 / tile]]);
    face([e[3], e[0], r0], [[-hw / tile, 0], [hw / tile, 0], [0, s2 / tile]]);
  } else {
    // oitões triangulares
    for (const [a, b, rr] of [[e[1], e[2], r1], [e[3], e[0], r0]]) {
      const pa = [a[0], a[1], z], pb = [b[0], b[1], z];
      face([pa, pb, rr], [[0, 0], [hw / tile, 0], [hw / 2 / tile, (zr - z) / tile]]);
    }
  }
}

// retângulo de área mínima (direções das arestas do contorno)
export function minRect(ring) {
  let best = null;
  for (let k = 0; k < ring.length; k++) {
    const [xa, ya] = ring[k], [xb, yb] = ring[(k + 1) % ring.length];
    const L = Math.hypot(xb - xa, yb - ya);
    if (L < 0.5) continue;
    const ux = (xb - xa) / L, uy = (yb - ya) / L;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of ring) {
      const a = x * ux + y * uy, b = -x * uy + y * ux;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    }
    const area = (a1 - a0) * (b1 - b0);
    if (!best || area < best.area) {
      const am = (a0 + a1) / 2, bm = (b0 + b1) / 2;
      best = { area, ux, uy, L: a1 - a0, W: b1 - b0, cx: am * ux - bm * uy, cy: am * uy + bm * ux };
    }
  }
  if (best.W > best.L) {
    const { ux, uy } = best;
    Object.assign(best, { ux: -uy, uy: ux, L: best.W, W: best.L });
  }
  return best;
}


const ROOF_TINTS = [
  [0xffffff, 0xe8e4dc, 0xd6d2ca, 0xf4efe4, 0xc9c6c0].map((c) => new Color(c)), // cerâmica (mais ou menos envelhecida)
  [0xffffff, 0xdedad2, 0xc8c4bc, 0xb8b6b0, 0xe9e4d8].map((c) => new Color(c)), // laje / manta
  [0xffffff, 0xdfe3e6, 0xc4c9cc, 0xe9e2d6, 0xb9bfc4].map((c) => new Color(c)), // metal
];
function roofTint(seed, kind) {
  const arr = ROOF_TINTS[kind];
  return arr[Math.floor((seed * 7.31 % 1) * arr.length)];
}
