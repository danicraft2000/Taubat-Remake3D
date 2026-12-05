// Plano tangente local (m, x = leste, y = norte) com origem na Praça Dom Epaminondas — mesmo
// cálculo de tools/geo.py, para que o app e o pipeline posicionem tudo nas mesmas coordenadas.
export const ORIGIN = { lon: -45.5559, lat: -23.0267 };
const A = 6378137.0;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);

function metersPerDegree(latDeg) {
  const lat = (latDeg * Math.PI) / 180;
  const s = Math.sin(lat);
  const n = A / Math.sqrt(1 - E2 * s * s);
  const m = (A * (1 - E2)) / Math.pow(1 - E2 * s * s, 1.5);
  return [(Math.PI / 180) * n * Math.cos(lat), (Math.PI / 180) * m];
}
const [, MY] = metersPerDegree(ORIGIN.lat);

export function toLocal(lon, lat) {
  const dlon = lon - ORIGIN.lon;
  const dlat = lat - ORIGIN.lat;
  const [mx, my] = metersPerDegree(ORIGIN.lat + dlat / 2);
  return [dlon * mx, dlat * my];
}

export function toLonLat(x, y) {
  let lat = ORIGIN.lat + y / MY;
  const [mx, my] = metersPerDegree((lat + ORIGIN.lat) / 2);
  lat = ORIGIN.lat + y / my;
  return [ORIGIN.lon + x / mx, lat];
}

// Mundo Three.js: X = leste, Y = altitude (m), Z = -norte
export const worldX = (x) => x;
export const worldZ = (y) => -y;
