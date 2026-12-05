// Worker de geração do entorno: edifícios (arrays de geometria) e pintura do chão de cada tile de 500 m,
// fora da thread principal para a navegação não travar enquanto a cidade é carregada.
import { TerrainSampler } from '../three/terrain.js';
import { buildTileBuildingArrays } from '../three/buildingsCore.js';
import { paintTile, paintNight } from '../three/groundPainter.js';

let terrain = null;
let man = null;

async function bitmapOf(canvas) {
  if (canvas.transferToImageBitmap) return canvas.transferToImageBitmap();
  return createImageBitmap(canvas);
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
      const map = await bitmapOf(paintTile(m.tile, m.size, man));
      const night = await bitmapOf(paintNight(m.tile, m.nsize));
      self.postMessage({ id: m.id, result: { map, night } }, [map, night]);
    }
  } catch (err) {
    self.postMessage({ id: m.id, error: String(err && err.stack || err) });
  }
};
