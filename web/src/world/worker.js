// Worker de geração do entorno: edifícios (arrays de geometria) e pintura do chão de cada tile de 500 m,
// fora da thread principal para a navegação não travar enquanto a cidade é carregada.
import { TerrainSampler } from '../three/terrain.js';
import { buildTileBuildingArrays } from '../three/buildingsCore.js';
import { paintTile, paintNight } from '../three/groundPainter.js';

let terrain = null;
let man = null;

function pixelsOf(canvas, channels) {
  const { width, height } = canvas;
  const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  if (channels === 4) return new Uint8Array(rgba.buffer);
  const out = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = rgba[j];
  return out;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      terrain = new TerrainSampler(m.terrain);
      man = m.man;
      self.postMessage({ id: m.id, ok: true, offscreen: typeof OffscreenCanvas !== 'undefined' });
      return;
    }
    if (m.type === 'buildings') {
      const r = buildTileBuildingArrays(m.list, m.ox, m.oy, terrain);
      const tr = r ? [r.position.buffer, r.normal.buffer, r.uv.buffer, r.color.buffer, r.cell.buffer] : [];
      self.postMessage({ id: m.id, result: r }, tr);
      return;
    }
    if (m.type === 'ground') {
      const map = pixelsOf(paintTile(m.tile, m.size, man), 4);
      const night = pixelsOf(paintNight(m.tile, m.nsize), 1);
      self.postMessage({ id: m.id, result: { map, night, size: m.size, nsize: m.nsize } }, [map.buffer, night.buffer]);
    }
  } catch (err) {
    self.postMessage({ id: m.id, error: String(err && err.stack || err) });
  }
};
