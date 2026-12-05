// Compacta os glTF exportados do Blender (public/models) no próprio lugar:
// deduplicação, solda de vértices idênticos, reordenação, quantização e EXT_meshopt_compression.
// As texturas continuam externas e compartilhadas (../textures/*.jpg), carregadas uma vez só no app.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/models');
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const only = process.argv.slice(2);
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.gltf') && (!only.length || only.some((o) => f.startsWith(o))));
let before = 0;
let after = 0;
for (const f of files) {
  const p = path.join(DIR, f);
  const json = JSON.parse(fs.readFileSync(p, 'utf8'));
  if ((json.extensionsUsed || []).includes('EXT_meshopt_compression')) continue; // já compactado
  const bins = (json.buffers || []).map((b) => path.join(DIR, b.uri));
  before += bins.reduce((s, b) => s + fs.statSync(b).size, 0);
  const doc = await io.read(p);
  await doc.transform(dedup(), weld(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  // mantém as imagens fora do arquivo e não regrava as texturas compartilhadas
  for (const t of doc.getRoot().listTextures()) t.setImage(new Uint8Array(0));
  const { json: out, resources } = await io.writeJSON(doc, { format: 'gltf', basename: f.replace(/\.gltf$/, '') });
  for (const b of bins) fs.rmSync(b, { force: true });
  for (const [uri, data] of Object.entries(resources)) {
    if (uri.endsWith('.bin')) {
      fs.writeFileSync(path.join(DIR, uri), data);
      after += data.byteLength;
    }
  }
  fs.writeFileSync(p, JSON.stringify(out));
  console.log(f.padEnd(42), Object.keys(resources).filter((u) => u.endsWith('.bin')).join(' '));
}
console.log(`binários: ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
