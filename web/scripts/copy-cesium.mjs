// Copia os recursos estáticos do CesiumJS (workers, widgets, assets) para public/cesium (não versionado).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'node_modules', 'cesium', 'Build', 'Cesium');
const dst = path.join(root, 'public', 'cesium');
if (fs.existsSync(path.join(dst, 'Workers'))) process.exit(0);
for (const d of ['Workers', 'ThirdParty', 'Assets', 'Widgets']) {
  fs.cpSync(path.join(src, d), path.join(dst, d), { recursive: true });
}
console.log('Cesium copiado para public/cesium');
