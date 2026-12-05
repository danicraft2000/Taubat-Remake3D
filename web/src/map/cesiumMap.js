// Modo Mapa (CesiumJS): globo com o mesmo relevo do modo 3D (grade de 10 m + serras de 250 m), mapa base
// gerado localmente a partir do OSM (tiles z12–16 + visão geral), marcadores e modelos leves dos monumentos.
// Nenhum serviço externo (Ion, Bing) é usado.
import { toLonLat, toLocal } from '../core/geo.js';

const STATUS_COR = { confirmada: '#3fa36b', confirmada_por_correspondencia: '#3fa36b', provisoria: '#d9a23a', pendente: '#c9563f' };

function pinCanvas(color, ring = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 36; c.height = 48;
  const g = c.getContext('2d');
  g.beginPath();
  g.moveTo(18, 46);
  g.bezierCurveTo(6, 30, 3, 24, 3, 17);
  g.arc(18, 17, 15, Math.PI, 0);
  g.bezierCurveTo(33, 24, 30, 30, 18, 46);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = ring;
  g.stroke();
  g.beginPath();
  g.arc(18, 17, 6, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  return c;
}

export async function createMap(container, { data, man, terrain, overview, onSelect, onReady }) {
  if (!document.querySelector('link[data-cesium]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = './cesium/Widgets/widgets.css';
    link.dataset.cesium = '1';
    document.head.appendChild(link);
  }
  const Cesium = await import('cesium');
  const R = Cesium.Math.toDegrees;
  const W = 32;
  const tiling = new Cesium.GeographicTilingScheme();
  const terrainProvider = new Cesium.CustomHeightmapTerrainProvider({
    width: W, height: W, tilingScheme: tiling,
    credit: 'Relevo: Copernicus DEM GLO-30 © DLR/Airbus/ESA',
    callback: (x, y, level) => {
      const rect = tiling.tileXYToRectangle(x, y, level);
      const out = new Float32Array(W * W);
      for (let j = 0; j < W; j++) {
        const lat = R(rect.north + (rect.south - rect.north) * (j / (W - 1)));
        for (let i = 0; i < W; i++) {
          const lon = R(rect.west + (rect.east - rect.west) * (i / (W - 1)));
          if (Math.abs(lat + 23.03) > 0.5 || Math.abs(lon + 45.56) > 0.5) { out[j * W + i] = 0; continue; }
          const [lx, ly] = toLocal(lon, lat);
          out[j * W + i] = Math.abs(lx) < 39000 && Math.abs(ly) < 39000 ? terrain.height(lx, ly) : 0;
        }
      }
      return out;
    },
  });
  const viewer = new Cesium.Viewer(container, {
    baseLayer: false, terrainProvider, animation: false, timeline: false, geocoder: false, homeButton: false,
    sceneModePicker: false, baseLayerPicker: false, navigationHelpButton: false, fullscreenButton: false,
    infoBox: false, selectionIndicator: false, requestRenderMode: true, maximumRenderTimeChange: Infinity,
  });
  const scene = viewer.scene;
  // luz do sol fixa às 10h30 de hoje em Taubaté (UTC-3): o mapa fica legível a qualquer hora real
  const d = new Date();
  viewer.clock.currentTime = Cesium.JulianDate.fromDate(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 13, 30)));
  viewer.clock.shouldAnimate = false;
  scene.globe.baseColor = Cesium.Color.fromCssColorString('#cfd3c1');
  scene.globe.depthTestAgainstTerrain = true;
  scene.globe.maximumScreenSpaceError = 1.5;
  scene.fog.enabled = true;
  // mapa base: visão geral (6 m/px) + tiles detalhados
  const [w0, s0] = toLonLat(overview.x0, overview.y0);
  const [e0, n0] = toLonLat(overview.x1, overview.y1);
  const credit = '© colaboradores do OpenStreetMap (ODbL), via Overture Maps';
  try {
    const ov = await Cesium.SingleTileImageryProvider.fromUrl('map/overview.png', { rectangle: Cesium.Rectangle.fromDegrees(w0, s0, e0, n0), credit });
    viewer.imageryLayers.addImageryProvider(ov);
  } catch (e) { console.warn('overview', e); }
  const tr = overview.tiles.ret;
  viewer.imageryLayers.addImageryProvider(new Cesium.UrlTemplateImageryProvider({
    url: 'map/tiles/{z}/{x}/{y}.png', minimumLevel: overview.tiles.zmin, maximumLevel: overview.tiles.zmax,
    rectangle: Cesium.Rectangle.fromDegrees(tr[0], tr[1], tr[2], tr[3]), credit,
  }));
  // marcadores e modelos
  const pos = (lon, lat, h) => Cesium.Cartesian3.fromDegrees(lon, lat, h);
  const items = new Map();
  // nomes só de perto, ao passar o mouse ou no selecionado: de longe eles se sobrepõem no centro
  const NEAR = new Cesium.DistanceDisplayCondition(0, 2600);
  const ALWAYS = new Cesium.DistanceDisplayCondition(0, Number.MAX_VALUE);
  const shown = new Set();
  const showLabel = (id, key, on) => {
    const it = items.get(id);
    if (!it || !it.ent.label) return;
    if (on) it[key] = true; else delete it[key];
    it.ent.label.distanceDisplayCondition = it.hover || it.sel ? ALWAYS : NEAR;
    scene.requestRender();
  };
  for (const r of data.referencias) {
    const m = r.modelo || {};
    const top = m.bbox ? m.bbox[1][2] : 10;
    const ent = viewer.entities.add({
      id: r.id,
      position: pos(r.lon, r.lat, r.alt + top + 6),
      billboard: { image: pinCanvas(STATUS_COR[r.status] || '#c8402c'), verticalOrigin: Cesium.VerticalOrigin.BOTTOM, scale: 0.75,
        disableDepthTestDistance: Number.POSITIVE_INFINITY },
      label: { text: r.nome_na_lista || r.nome, font: '600 13px system-ui, sans-serif', fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.fromCssColorString('#1b1f24'), outlineWidth: 3, style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM, pixelOffset: new Cesium.Cartesian2(0, -40),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: NEAR },
    });
    items.set(r.id, { r, ent, top });
  }
  for (const t of data.torres) {
    const ident = t.emissora && t.emissora !== 'não identificada';
    const ent = viewer.entities.add({
      id: t.id,
      position: pos(t.lon, t.lat, t.alt + (t.modelo?.bbox?.[1][2] || 40) + 3),
      point: { pixelSize: 8, color: Cesium.Color.fromCssColorString(ident ? '#7a5cc4' : '#9a8cc0'), outlineColor: Cesium.Color.WHITE,
        outlineWidth: 1.5, disableDepthTestDistance: Number.POSITIVE_INFINITY },
      label: ident ? { text: `Torre ${t.emissora}`, font: '12px system-ui, sans-serif', fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.BLACK, outlineWidth: 3, style: Cesium.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cesium.Cartesian2(0, -14),
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 6000), disableDepthTestDistance: Number.POSITIVE_INFINITY } : undefined,
    });
    items.set(t.id, { r: t, ent, top: t.modelo?.bbox?.[1][2] || 40 });
  }
  for (const b of man.bairros || []) {
    const [lon, lat] = toLonLat(b.x, b.y);
    viewer.entities.add({
      position: pos(lon, lat, b.z + 30),
      label: { text: b.nome.toUpperCase(), font: '600 12px system-ui, sans-serif', fillColor: Cesium.Color.fromCssColorString('#3b3326'),
        outlineColor: Cesium.Color.fromCssColorString('#f4f1ea'), outlineWidth: 3, style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(1500, 20000), disableDepthTestDistance: Number.POSITIVE_INFINITY },
    });
  }
  // modelos leves (mesmos glTF do modo 3D; eixo Y para cima -> Leste/Norte/Cima).
  // Sem atributo TANGENT o Cesium aplica o mapa de normais de forma errada (fachadas escuras, como metal):
  // na escala do mapa basta a normal geométrica. O brilho noturno das janelas também fica desligado de dia.
  const mapShader = new Cesium.CustomShader({
    fragmentShaderText: `void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
      material.normalEC = normalize(fsInput.attributes.normalEC);
      material.emissive = vec3(0.0);
    }`,
  });
  const all = [...data.referencias, ...data.torres];
  Promise.all(all.map(async (r) => {
    const m = r.modelo;
    if (!m) return;
    const [lon, lat] = toLonLat(m.x ?? r.x, m.y ?? r.y);
    try {
      // o glTF já está em (leste, cima, sul): só a conversão Y->Z; sem a correção de "frente" Z->X do Cesium
      const model = await Cesium.Model.fromGltfAsync({
        url: m.arquivo_lod1 || m.arquivo, id: r.id, upAxis: Cesium.Axis.Y, forwardAxis: Cesium.Axis.X, customShader: mapShader,
        modelMatrix: Cesium.Transforms.eastNorthUpToFixedFrame(pos(lon, lat, m.alt ?? r.alt)),
      });
      scene.primitives.add(model);
    } catch (e) { console.warn('modelo', r.id, e); }
  })).then(() => scene.requestRender());

  const handler = new Cesium.ScreenSpaceEventHandler(scene.canvas);
  let hovered = null;
  handler.setInputAction((ev) => {
    const picked = scene.pick(ev.endPosition);
    let id = picked ? picked.id?.id ?? picked.id ?? picked.primitive?.id ?? null : null;
    if (typeof id !== 'string' || !items.has(id)) id = null;
    if (id === hovered) return;
    if (hovered) showLabel(hovered, 'hover', false);
    hovered = id;
    if (id) showLabel(id, 'hover', true);
    scene.canvas.style.cursor = id ? 'pointer' : '';
  }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  handler.setInputAction((ev) => {
    const picked = scene.pick(ev.position);
    let id = null;
    if (picked) id = picked.id?.id ?? picked.id ?? picked.primitive?.id ?? null;
    if (typeof id === 'string' && items.has(id)) onSelect(id);
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  const home = () => {
    const [lon, lat] = toLonLat(150, -2600);
    viewer.camera.setView({ destination: pos(lon, lat, 3200), orientation: { heading: Cesium.Math.toRadians(5), pitch: Cesium.Math.toRadians(-42), roll: 0 } });
  };
  home();
  onReady && onReady();

  return {
    viewer,
    Cesium,
    flyTo(id) {
      const it = items.get(id);
      if (!it) return;
      for (const k of [...shown]) { showLabel(k, 'sel', false); shown.delete(k); }
      showLabel(id, 'sel', true);
      shown.add(id);
      const r = it.r;
      const center = pos(r.lon, r.lat, r.alt + it.top * 0.4);
      const size = r.modelo?.bbox ? Math.hypot(r.modelo.bbox[1][0] - r.modelo.bbox[0][0], r.modelo.bbox[1][1] - r.modelo.bbox[0][1]) : 60;
      viewer.camera.flyToBoundingSphere(new Cesium.BoundingSphere(center, Math.max(30, size / 2)), {
        offset: new Cesium.HeadingPitchRange(Cesium.Math.toRadians(((r.fachada_azimute ?? 160) + 180) % 360), Cesium.Math.toRadians(-30), Math.max(220, size * 2.6)),
        duration: 1.8,
      });
    },
    // posição da câmera do mapa no sistema local (para abrir o 3D no mesmo lugar)
    focusLocal() {
      const c = viewer.camera.pickEllipsoid(new Cesium.Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2));
      if (!c) return null;
      const g = Cesium.Cartographic.fromCartesian(c);
      return toLocal(R(g.longitude), R(g.latitude));
    },
    show() { viewer.useDefaultRenderLoop = true; viewer.resize(); scene.requestRender(); },
    hide() { viewer.useDefaultRenderLoop = false; },
    home,
  };
}
