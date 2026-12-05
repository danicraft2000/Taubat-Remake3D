// Pinta a textura de chão (0,5 m/px) de um tile de 500 m a partir dos dados vetoriais do pacote regional:
// uso do solo, água, calçadas, asfalto e faixas de sinalização. Mesmas cores de tools/build_ground.py.
// A linha 0 do canvas é o SUL do tile (textura usada com flipY = false, como ImageBitmap vindo do worker).
const ORDER = [11, 10, 9, 8, 13, 12, 15, 14, 16, 1, 7, 2, 3, 4, 5, 6, 20, 21];
const URBAN = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'trunk']);
const MARKED = new Set(['primary', 'secondary', 'tertiary', 'trunk', 'motorway']);

const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

export function makeCanvas(size) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size)
    : Object.assign(document.createElement('canvas'), { width: size, height: size });
  c.getContext('2d', { willReadFrequently: true });
  return c;
}

// Brilho noturno no chão (mapa emissivo): manchas de luz dos postes e das vitrines comerciais.
export function paintNight(tile, size) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  if (!tile) return canvas;
  const s = size / 500; // px por m
  ctx.globalCompositeOperation = 'lighter';
  for (const b of tile.b || []) {
    if (b[0] !== 1 && b[0] !== 3) continue;
    const f = b[4];
    ctx.beginPath();
    for (let k = 0; k < f.length; k += 2) {
      const px = f[k] * s / 10, py = f[k + 1] * s / 10;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,236,200,0.22)';
    ctx.lineWidth = Math.max(1, 5 * s);
    ctx.stroke();
  }
  const R = 12 * s;
  for (const p of tile.p || []) {
    // a luminária fica na ponta do braço de 1,9 m (+X local do poste)
    const a = ((p[2] || 0) / 100) * Math.PI / 180;
    const x = (p[0] + Math.cos(a) * 1.9) * s, y = (p[1] + Math.sin(a) * 1.9) * s;
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
  }
  return canvas;
}

export function paintTile(tile, size, man) {
  const cores = man.chao.cores;
  const classes = man.classes_via;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const s = size / 5000; // px por dm
  ctx.fillStyle = rgb(cores.chao);
  ctx.fillRect(0, 0, size, size);
  const path = (flat, close) => {
    ctx.beginPath();
    for (let k = 0; k < flat.length; k += 2) {
      const px = flat[k] * s, py = flat[k + 1] * s;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    if (close) ctx.closePath();
  };
  if (tile) {
    const lus = tile.l || [];
    for (const code of ORDER) {
      const col = cores.uso_do_solo[code];
      if (!col) continue;
      ctx.fillStyle = rgb(col);
      for (const [c, rings] of lus) {
        if (c !== code) continue;
        ctx.beginPath();
        for (const ring of rings) {
          for (let k = 0; k < ring.length; k += 2) {
            const px = ring[k] * s, py = ring[k + 1] * s;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath();
        }
        ctx.fill('evenodd');
      }
    }
    // pátios/edificações (escondidos sob os prédios 3D)
    ctx.fillStyle = 'rgb(92,88,84)';
    for (const b of tile.b || []) { path(b[4], true); ctx.fill(); }
    const roads = tile.r || [];
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = rgb(cores.calcada);
    for (const [ci, wdm, pts] of roads) {
      if (!URBAN.has(classes[ci])) continue;
      ctx.lineWidth = (wdm + 40) * s;
      path(pts, false);
      ctx.stroke();
    }
    // meio-fio (linha clara entre calçada e pista)
    ctx.strokeStyle = 'rgb(178,174,166)';
    for (const [ci, wdm, pts] of roads) {
      if (!URBAN.has(classes[ci])) continue;
      ctx.lineWidth = (wdm + 4) * s;
      path(pts, false);
      ctx.stroke();
    }
    for (const [ci, wdm, pts] of roads) {
      const cls = classes[ci];
      ctx.strokeStyle = rgb(cores.vias[cls] || cores.asfalto);
      ctx.lineWidth = Math.max(1, wdm * s);
      path(pts, false);
      ctx.stroke();
    }
    // trilhos
    ctx.strokeStyle = 'rgb(60,58,56)';
    for (const [ci, wdm, pts] of roads) {
      if (classes[ci] !== 'standard_gauge') continue;
      ctx.lineWidth = Math.max(1, 3 * s);
      ctx.setLineDash([6 * s, 6 * s]);
      path(pts, false);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // faixa central amarela tracejada e bordas brancas nas vias principais
    ctx.strokeStyle = 'rgba(222,190,70,0.9)';
    ctx.lineWidth = Math.max(1, 1.6 * s * 10 / 10);
    ctx.setLineDash([30 * s, 40 * s]);
    for (const m of tile.m || []) { path(m, false); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.lineCap = 'butt';
    for (const [ci, wdm, pts] of roads) {
      if (!MARKED.has(classes[ci]) || wdm < 85) continue;
      ctx.strokeStyle = 'rgba(230,230,224,0.55)';
      ctx.lineWidth = (wdm - 6) * s;
      path(pts, false);
      ctx.stroke();
      ctx.strokeStyle = rgb(cores.asfalto);
      ctx.lineWidth = (wdm - 9) * s;
      ctx.stroke();
    }
    // reaplica o tracejado central por cima do asfalto redesenhado
    ctx.strokeStyle = 'rgba(222,190,70,0.9)';
    ctx.lineWidth = Math.max(1, 1.6 * s);
    ctx.setLineDash([30 * s, 40 * s]);
    for (const m of tile.m || []) { path(m, false); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  return canvas;
}
