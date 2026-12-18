// Worker do mundo da caminhada: arrays dos prédios e pintura do chão de cada tile de 500 m (mesmas funções do
// app Taubaté 3D), fora da thread principal. A linha azul da rota é uma malha à parte (faixa.js).
import { Terreno } from './dados.js';
import { buildTileBuildingArrays } from '../three/buildingsCore.js';
import { paintTile, paintNight } from '../three/groundPainter.js';

let terreno = null;
let man = null;

function pixelsOf(canvas, channels) {
  const { width, height } = canvas;
  const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  if (channels === 4) return new Uint8Array(rgba.buffer);
  const out = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = rgba[j];
  return out;
}

self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      terreno = new Terreno(m.terreno);
      man = m.man;
      self.postMessage({ id: m.id, ok: true, offscreen: typeof OffscreenCanvas !== 'undefined' });
      return;
    }
    if (m.type === 'buildings') {
      const T = { height: (x, y) => terreno.height(x + m.ox, y + m.oy) };
      const r = buildTileBuildingArrays(m.list, 0, 0, T);
      const tr = r ? [r.position.buffer, r.normal.buffer, r.uv.buffer, r.color.buffer, r.cell.buffer] : [];
      self.postMessage({ id: m.id, result: r }, tr);
      return;
    }
    if (m.type === 'ground') {
      const c = paintTile(m.tile, m.size, man);
      const map = pixelsOf(c, 4);
      const night = pixelsOf(paintNight(m.tile, m.nsize), 1);
      self.postMessage({ id: m.id, result: { map, night, size: m.size, nsize: m.nsize } }, [map.buffer, night.buffer]);
    }
  } catch (err) {
    self.postMessage({ id: m.id, error: String((err && err.stack) || err) });
  }
};
