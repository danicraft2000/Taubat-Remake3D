#!/usr/bin/env python3
"""Monta a versão do jogo Caminhada Center Vale para publicar como artefato do Claude (claude.ai).

Parte do build (rode antes, em web/: npm run build) e copia só o que caminhada.html usa para
web/dist-artefato/ (ou para a pasta passada como argumento), com a página como index.html.
A hospedagem de artefatos só serve tipos de texto e imagem: os .bin viram JSON com base64 e cada
glTF + .bin vira um GLB em base64 (o jogo decodifica em src/core/binario.js).
"""
import json, re, shutil, sys
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / 'web'
D = WEB / 'dist'
A = Path(sys.argv[1]) if len(sys.argv) > 1 else WEB / 'dist-artefato'
if A.exists(): shutil.rmtree(A)
for sub in ['assets', 'caminhada/tiles', 'data', 'models', 'textures', 'world']: (A / sub).mkdir(parents=True)

html = (D / 'caminhada.html').read_text(encoding='utf-8')
(A / 'index.html').write_text(html, encoding='utf-8')

# assets: os referenciados pela página e, recursivamente, pelos próprios JS (imports e o worker)
fila = re.findall(r'\./assets/([A-Za-z0-9_.-]+)', html)
vistos = set()
while fila:
    f = fila.pop()
    if f in vistos: continue
    vistos.add(f)
    shutil.copy(D / 'assets' / f, A / 'assets' / f)
    if f.endswith('.js'):
        js = (D / 'assets' / f).read_text(encoding='utf-8')
        fila += re.findall(r'from\s*"\./([A-Za-z0-9_.-]+\.js)"', js)
        fila += re.findall(r'import\("\./([A-Za-z0-9_.-]+\.js)"\)', js)
        fila += re.findall(r'(worker-[A-Za-z0-9_-]+\.js)', js)
print('assets', sorted(vistos))

for f in (D / 'caminhada').glob('*'):
    if f.is_file(): shutil.copy(f, A / 'caminhada' / f.name)
for f in (D / 'caminhada' / 'tiles').glob('*.json'): shutil.copy(f, A / 'caminhada' / 'tiles' / f.name)

modelos = ['taubate-shopping.gltf', 'taubate-shopping.bin', 'taubate-shopping.lod1.gltf', 'taubate-shopping.lod1.bin']
for m in modelos: shutil.copy(D / 'models' / m, A / 'models' / m)

# texturas: as do cena.js + as que os glTF do shopping referenciam
src = (WEB / 'src/caminhada/cena.js').read_text(encoding='utf-8')
blk = src[src.index('const spec = {'):src.index('const keys =')]
tex = set(re.findall(r"'([a-z_]+\.(?:png|jpg))'", blk))
for g in modelos[::2]:
    for im in json.loads((D / 'models' / g).read_text())['images']: tex.add(im['uri'].split('/')[-1])
for t in sorted(tex): shutil.copy(D / 'textures' / t, A / 'textures' / t)
print('texturas', len(tex))

# landmarks: só o que o jogo lê (o modelo do Taubaté Shopping)
d = json.loads((D / 'data/landmarks.json').read_text(encoding='utf-8'))
r = next(r for r in d['referencias'] if r['id'] == 'taubate-shopping')
m = {k: v for k, v in r['modelo'].items() if k != 'fontes'}
out = {'referencias': [{'id': r['id'], 'nome': r['nome'], 'x': r['x'], 'y': r['y'], 'alt': r['alt'], 'modelo': m}], 'torres': []}
(A / 'data/landmarks.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')

man = json.loads((D / 'world/manifest.json').read_text(encoding='utf-8'))
(A / 'world/manifest.json').write_text(json.dumps({k: man[k] for k in ['versao', 'chao', 'classes_via', 'atribuicao']}, ensure_ascii=False, indent=1), encoding='utf-8')

# A hospedagem de artefatos não serve .bin nem .gltf: os binários viram JSON com base64 (o jogo decodifica,
# ver src/core/binario.js) e cada glTF + .bin vira um GLB em base64 (texturas continuam como arquivos).
import base64, struct
def b64json(dados, descricao):
    return json.dumps({'descricao': descricao, 'bytes': len(dados), 'base64': base64.b64encode(dados).decode('ascii')})
rj_p = A / 'caminhada/rota.json'
rj = json.loads(rj_p.read_text(encoding='utf-8'))
descr = {'relevo_corredor.bin': 'Relevo do corredor da rota: alturas uint16 little-endian, grade de 10 m por tile de 500 m (51x51), na ordem da lista de tiles.',
         'relevo_regional.bin': 'Relevo regional: alturas uint16 little-endian, grade de 250 m (313x361).',
         'cobertura_regional.bin': 'Cobertura do solo regional: classes uint8, grade de 250 m (313x361).'}
for alvo in [rj['tiles']['relevo'], rj['regional'], rj['regional']['cobertura']]:
    nome = alvo['arquivo']
    (A / 'caminhada' / (nome + '.json')).write_text(b64json((A / 'caminhada' / nome).read_bytes(), descr[nome]), encoding='utf-8')
    (A / 'caminhada' / nome).unlink()
    alvo['arquivo'] = nome + '.json'
rj_p.write_text(json.dumps(rj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

def glb(gltf_path):
    d = json.loads(gltf_path.read_text())
    b0 = d['buffers'][0]
    binario = (gltf_path.parent / b0['uri']).read_bytes()
    assert b0['byteLength'] == len(binario)
    d['buffers'][0] = {k: v for k, v in b0.items() if k != 'uri'}
    js = json.dumps(d, separators=(',', ':')).encode('utf-8')
    js += b' ' * (-len(js) % 4)
    bb = binario + b'\0' * (-len(binario) % 4)
    total = 12 + 8 + len(js) + 8 + len(bb)
    return struct.pack('<4sII', b'glTF', 2, total) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(bb), b'BIN\0') + bb
lm_p = A / 'data/landmarks.json'
lm = json.loads(lm_p.read_text(encoding='utf-8'))
mod = lm['referencias'][0]['modelo']
for k in ['arquivo', 'arquivo_lod1']:
    g = A / mod[k]
    novo = mod[k].replace('.gltf', '.glb.json')
    (A / novo).write_text(b64json(glb(g), 'Modelo 3D do Taubaté Shopping (GLB em base64, malha com EXT_meshopt_compression; texturas em textures/).'), encoding='utf-8')
    mod[k] = novo
for f in list((A / 'models').glob('*.gltf')) + list((A / 'models').glob('*.bin')): f.unlink()
lm_p.write_text(json.dumps(lm, ensure_ascii=False, indent=1), encoding='utf-8')

arqs = [p for p in A.rglob('*') if p.is_file()]
tipos = sorted({p.suffix for p in arqs})
print('extensões', tipos)
print('arquivos', len(arqs), 'MB', round(sum(p.stat().st_size for p in arqs) / 2**20, 2), 'maior', max(arqs, key=lambda p: p.stat().st_size).name)
