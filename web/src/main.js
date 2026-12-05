// Taubaté 3D — inicialização: dados, terreno, cena 3D, painel, minimapa, modo mapa (Cesium, sob demanda).
import './style.css';
import { Terrain } from './three/terrain.js';
import { App3D } from './three/app3d.js';
import { Minimap } from './three/minimap.js';
import { resolveQuality } from './core/quality.js';
import { Panel } from './ui/panel.js';

const $ = (id) => document.getElementById(id);
const loading = $('loading');
const bar = loading.querySelector('.bar i');
const msg = loading.querySelector('p');
const progress = (f, text) => { bar.style.width = `${Math.round(f * 100)}%`; if (text) msg.textContent = text; };

async function fetchOk(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r;
}
const json = (u) => fetchOk(u).then((r) => r.json());
const bin = (u) => fetchOk(u).then((r) => r.arrayBuffer());
const image = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const hhmm = (h) => { const m = Math.round(h * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

function webgl2() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

function credits(data, man) {
  const f = data.fontes || {};
  const lines = [
    `Mapa e contornos: ${f.osm || man.atribuicao}`,
    f.contornos_complementares && `Contornos complementares: ${f.contornos_complementares}.`,
    f.registros_poi && `Endereços: ${f.registros_poi}.`,
    f.elevacao && `Relevo: ${f.elevacao}.`,
    'Monumentos: reconstrução procedural no Blender a partir das fotos de referência do usuário (não publicadas) e dos contornos do OSM; partes sem foto estão marcadas como estimadas em cada ficha.',
    'Texturas: geradas proceduralmente para este projeto. Edifícios vizinhos, árvores e postes sem cadastro: estimados a partir do OSM.',
    'Bibliotecas: three.js (MIT), CesiumJS (Apache-2.0), meshoptimizer (MIT).',
  ].filter(Boolean);
  const el = $('credits');
  el.textContent = '';
  for (const l of lines) { const p = document.createElement('p'); p.textContent = l; el.appendChild(p); }
}

async function main() {
  if (!webgl2()) {
    progress(0, 'Este navegador não oferece WebGL 2, necessário para a cena 3D. Atualize o navegador ou ative a aceleração gráfica.');
    return;
  }
  const params = new URLSearchParams(location.search);
  const qSel = $('quality');
  const qName = params.get('q') || localStorage.getItem('taubate3d.qualidade') || 'auto';
  qSel.value = ['auto', 'baixa', 'media', 'alta'].includes(qName) ? qName : 'auto';
  let quality = resolveQuality(qSel.value);
  progress(0.02, 'Carregando dados geográficos…');
  const [man, data, tb, hb, overview] = await Promise.all([
    json('world/manifest.json'), json('data/landmarks.json'), bin('world/terrain.bin'), bin('world/horizon.bin'), json('map/overview.json'),
  ]);
  const terrain = new Terrain(man, tb, hb);
  credits(data, man);
  const app = new App3D($('view3d'), { man, data, terrain, quality });
  window.taubate = { app, data, man, terrain };
  await app.init((f) => progress(0.05 + 0.93 * f, f < 0.3 ? 'Carregando texturas…' : f < 0.7 ? 'Carregando monumentos…' : 'Montando a cidade…'));

  // ------------------------------------------------------------ estado e seleção
  let view = '3d';
  let mapApi = null;
  let mapLoading = null;
  const points = [...data.referencias, ...data.torres].map((r) => ({ id: r.id, x: r.x, y: r.y, kind: r.osm?.classe === 'communication_tower' || r.id.startsWith('torre') ? 'torre' : 'ref' }));
  const ovImg = await image('map/overview.png').catch(() => null);
  const mm = new Minimap($('minimap'), ovImg, overview, points, (x, y, best) => (best ? select(best.id, 'minimapa') : app.flyToPoint(x, y)));

  const panel = new Panel(data, {
    select: (id, src) => select(id, src),
    close: () => { panel.close(); app.select(null); points.forEach((p) => { p.sel = false; }); history.replaceState(null, '', location.pathname + location.search); },
    action: (act, id) => {
      if (act === 'goto') app.flyTo(id);
      else if (act === 'map') setView('map').then(() => { panel.show(id, 'map'); mapApi && mapApi.flyTo(id); });
      else if (act === '3d') setView('3d').then(() => { panel.show(id, '3d'); app.flyTo(id); });
    },
  });

  function select(id, src) {
    panel.show(id, view === 'map' ? 'map' : '3d');
    points.forEach((p) => { p.sel = p.id === id; });
    app.select(id);
    if (!id.startsWith('pendente-')) {
      if (view === 'map') mapApi && mapApi.flyTo(id);
      else app.flyTo(id, { instant: src === 'inicio' });
    }
    history.replaceState(null, '', `#${id}`);
  }

  async function setView(mode) {
    if (mode === view) return;
    if (mode === 'map') {
      app.stop();
      $('view3d').classList.add('hidden');
      $('viewmap').classList.remove('hidden');
      document.body.classList.add('mapmode');
      if (!mapApi) {
        loading.classList.remove('done');
        progress(0.5, 'Carregando o mapa…');
        mapLoading ||= import('./map/cesiumMap.js').then(({ createMap }) => createMap($('viewmap'), {
          data, man, terrain, overview, onSelect: (id) => select(id, 'mapa'),
        }));
        try { mapApi = await mapLoading; } catch (e) {
          console.error(e);
          progress(0, `Não foi possível abrir o mapa: ${e.message}`);
          mapLoading = null;
          setTimeout(() => setView('3d'), 2500);
          return;
        }
        loading.classList.add('done');
      }
      mapApi.show();
      // centraliza o mapa onde a câmera 3D estava
      view = 'map';
    } else {
      mapApi && mapApi.hide();
      $('viewmap').classList.add('hidden');
      $('view3d').classList.remove('hidden');
      document.body.classList.remove('mapmode');
      view = '3d';
      app.resize();
      app.start();
    }
    $('btn-3d').classList.toggle('on', view === '3d');
    $('btn-map').classList.toggle('on', view === 'map');
    $('btn-3d').setAttribute('aria-selected', String(view === '3d'));
    $('btn-map').setAttribute('aria-selected', String(view === 'map'));
  }

  // ------------------------------------------------------------ controles
  app.on('pick', (id) => select(id, '3d'));
  app.on('minimap', (st) => mm.draw(st));
  app.on('stats', (s) => { $('stats').textContent = s; });
  app.on('mode', (m) => { $('nav').value = m; });
  const time = $('time');
  const setTime = (h) => { time.value = String(h); $('time-out').textContent = hhmm(h); app.setTime(h); $('btn-night').textContent = app.night > 0.5 ? '☀' : '☾'; };
  let tTimer = null;
  time.addEventListener('input', () => {
    $('time-out').textContent = hhmm(Number(time.value));
    clearTimeout(tTimer);
    tTimer = setTimeout(() => setTime(Number(time.value)), 60);
  });
  $('btn-night').addEventListener('click', () => setTime(app.night > 0.5 ? 10.5 : 20.25));
  $('nav').addEventListener('change', (e) => app.setMode(e.target.value));
  qSel.addEventListener('change', () => {
    localStorage.setItem('taubate3d.qualidade', qSel.value);
    quality = resolveQuality(qSel.value);
    app.applyQuality(quality);
  });
  $('btn-3d').addEventListener('click', () => setView('3d'));
  $('btn-map').addEventListener('click', () => setView('map'));
  $('btn-help').addEventListener('click', () => $('help').classList.remove('hidden'));
  $('help-close').addEventListener('click', () => $('help').classList.add('hidden'));
  $('help').addEventListener('click', (e) => { if (e.target === $('help')) $('help').classList.add('hidden'); });
  const h0 = Number(params.get('hora'));
  setTime(Number.isFinite(h0) && params.has('hora') ? Math.min(24, Math.max(0, h0)) : 10.5);

  app.start();
  loading.classList.add('done');
  const hash = decodeURIComponent(location.hash.slice(1));
  if (hash === 'mapa') setView('map');
  else if (hash && panel.byId.has(hash)) select(hash, 'inicio');
  window.taubate.select = select;
  window.taubate.setView = setView;
  window.taubate.map = () => mapApi;
  window.taubate.setTime = setTime;
  window.taubate.ready = true;
}

main().catch((e) => {
  console.error(e);
  progress(0, `Falha ao carregar: ${e.message}`);
});
