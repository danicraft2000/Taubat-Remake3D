# Taubaté 3D — monumentos e edifícios reais

Esta é uma reconstrução 3D de monumentos e edifícios de **Taubaté (SP)**, georreferenciada com o **OpenStreetMap** e explorável no navegador.
- No modo **Mapa** (CesiumJS), o visitante encontra cada referência sobre o relevo.
- No modo **Explorar 3D** (Three.js), ele percorre os monumentos e a cidade em volta, de dia ou de noite.

A cena é estática: não há pessoas nem veículos em movimento.

| | |
|---|---|
| Referências posicionadas | 20 (17 confirmadas, 1 confirmada por correspondência, 2 provisórias) e mais 12 torres do Alto São Pedro |
| Pendentes (não posicionadas) | torres do SBT e da TV Band Vale |
| Monumentos modelados | 32 modelos glTF (LOD0 + LOD1), ~330 mil triângulos, materiais PBR |
| Cidade em volta | 102 mil edifícios, 110 mil árvores, 26 mil postes, vias, calçadas e uso do solo |
| Relevo | Copernicus DEM GLO-30 (10 m na área urbana, serras até 40 km) |

Os documentos de apoio são:
- [`docs/identificacao-geografica.md`](docs/identificacao-geografica.md): a localização de cada referência, com objeto OSM, coordenadas, evidências e grau de confiança.
- [`docs/metodologia.md`](docs/metodologia.md): como tudo foi produzido, o que é estimado, LOD, otimização e orçamento de desempenho.
- [`docs/caminhada.md`](docs/caminhada.md): o jogo **Caminhada Center Vale**.

## Jogo: Caminhada Center Vale

`web/caminhada.html` é um jogo de simulação em 3D de uma caminhada de 50 km, do **Jardim Gurilândia** (Taubaté) ao **Center Vale Shopping** (São José dos Campos).
- O percurso passa pelo Taubaté Shopping, por Quiririm, pelo Centro de Caçapava, pela Fábrica da Nestlé, pelo Distrito Industrial de São José dos Campos e pela Havan São José dos Campos.
- O mundo da rota é real: vias, edifícios e relevo vêm do OSM e do Copernicus.
- Há duas cerimônias: a de abertura, antes da largada, e a de encerramento, depois da chegada.
- O jogador pode administrar o evento no **Painel do Dono**:
  - inscrições gratuitas só para moradores de Taubaté;
  - datas e horário;
  - velocidade do tempo;
  - água, alimento e medicação;
  - ônibus de apoio e de volta para Taubaté.
- Ou pode caminhar como **Caminhante**: inscrição, treinos, mochila, 50 km em 3ª pessoa, passaporte e certificado.

O jogo é uma simulação sem vínculo com as empresas e os locais citados. O "site de inscrição" é simulado e não envia dados. Veja [`docs/caminhada.md`](docs/caminhada.md).

## Como rodar

São necessários **Node.js 20 ou mais recente** e um navegador com **WebGL 2** (Chrome, Edge, Firefox ou Safari recentes).

```bash
cd web
npm install
npm run dev        # desenvolvimento: http://localhost:5173
npm run build      # site estático em web/dist
npm run preview    # serve o build em http://localhost:4173
```

`web/dist` é um site estático com caminhos relativos e funciona em qualquer servidor de arquivos, como GitHub Pages, Netlify ou nginx. O app não usa serviços externos: relevo, mapa base, texturas e modelos são servidos junto com ele.

### Parâmetros de endereço

| Parâmetro | Efeito |
|---|---|
| `?q=baixa`, `?q=media` ou `?q=alta` | força um perfil de qualidade (o padrão é automático) |
| `?hora=18.5` | hora inicial (0–24) |
| `#mapa` | abre no modo Mapa |
| `#catedral-sao-francisco-das-chagas` | abre direto num monumento (os IDs estão em `data/landmarks.json`) |

### Computadores com 8 GB de RAM

O perfil **Automático** escolhe **Média** em computadores com 8 GB e **Baixa** em celulares ou máquinas com 4 GB. O perfil pode ser trocado na barra inferior.
- No pior caso medido (renderização por software, com a memória de vídeo também na RAM), o navegador inteiro ocupa 1,45–1,55 GB.
- O carregamento inicial baixa ~16 MB.
- O resto da cidade vem aos poucos, conforme a câmera se move.
- O CesiumJS só é baixado quando o modo Mapa é aberto.

## Como explorar

| Modo | Controles |
|---|---|
| **Órbita** (padrão) | arrastar gira; botão direito (ou dois dedos) move; a roda aproxima |
| **Caminhar** | clique na cena para capturar o mouse; **W A S D** andam, **Shift** corre, **Esc** solta |
| **Mapa** | clique num marcador para abrir a ficha e depois em "Explorar em 3D" |

Mais recursos:
- A **lista lateral** agrupa as referências por categoria e tem busca sem acentos.
- Cada **ficha** mostra:
  - coordenadas e link do objeto OSM;
  - endereço e evidências da identificação;
  - nomes das fotos de referência;
  - partes estimadas.
- A **hora do dia** controla o sol real de Taubaté na data atual. O botão de lua leva direto à noite, com postes, vitrines e janelas acesas.
- O **minimapa** vai até o ponto clicado.

## Fidelidade e pendências

- A posição de cada monumento é a do seu objeto no OSM. Nenhuma coordenada foi inventada.
- **Teatro Metrópole** e **Prefeitura (Palácio Bom Conselho)** estão em **posição provisória**: não há objeto OSM com o nome, e a posição vem de um contorno real de edifício mais o endereço. A conferência na Overpass e no Street View é recomendada.
- As torres do **SBT** e da **TV Band Vale** estão **pendentes**. Não foi encontrado objeto OSM nem registro que as localize, e elas não foram posicionadas ao acaso. Para incluí-las, é preciso uma foto com referência de vizinhança, ou a coordenada ou o ID OSM da torre.
- As **12 torres do Alto São Pedro** estão nas posições OSM. Só a da TV Vanguarda tem a emissora identificada.
- **Museu Mazzaropi**, **Câmara Municipal** e **Avenida do Povo** foram modelados **sem fotografias de referência**. A base é o contorno OSM e a tipologia, e a fidelidade está marcada como baixa.
- **São estimadas e declaradas como tal:**
  - partes sem foto (fundos, laterais, alturas);
  - alturas dos edifícios vizinhos sem tag no OSM;
  - árvores e postes sem cadastro.
- As **fotografias enviadas** não estão no repositório. As fichas citam apenas o nome de cada arquivo.

## Estrutura do repositório

```
tools/                 pipeline de dados (Python)
  overture_extract.py    extrai OSM/Overture por faixa HTTP (sem Overpass)
  dem.py                 relevo Copernicus + filtro DSM→DTM
  landmarks_spec.py      roteiro de identificação de cada referência
  build_landmarks.py     cadastro georreferenciado + relatório de identificação
  caminhada_spec.py      roteiro do jogo Caminhada Center Vale (pontos e evidências)
  build_caminhada.py     rota, corredor, tiles e relevo do jogo
  build_world.py         terreno, horizonte e pacotes regionais do entorno
  build_ground.py        textura do chão distante (4 m/px)
  build_night.py         luzes noturnas do chão
  build_basemap.py       mapa base XYZ próprio + visão geral
  make_textures.py       texturas PBR procedurais e atlas de fachadas
  export_web_data.py     cadastro no formato do app
blender/               modelagem dos monumentos (bpy)
  archkit.py             biblioteca de arquitetura procedural
  monumentos/*.py        um script por monumento
  build_models.py        gera e exporta os glTF (LOD0/LOD1)
data/                  cadastro (landmarks.json/.geojson) e evidências; data/raw não é versionado
docs/                  identificação geográfica, metodologia e o jogo da caminhada
web/                   aplicação (Vite + Three.js + CesiumJS)
  caminhada.html         jogo Caminhada Center Vale (src/caminhada/, public/caminhada/)
  src/main.js            inicialização, interface, troca de modos
  src/three/             cena 3D: céu, terreno, edifícios, vegetação, monumentos, rótulos
  src/world/             streaming do entorno + Web Worker
  src/map/cesiumMap.js   modo Mapa
  src/ui/panel.js        lista e fichas
  public/                dados gerados: world/, models/, textures/, map/, data/
```

## Regenerar os dados

Os dados gerados já estão versionados em `web/public`. Para refazer tudo, use Python 3.13 com `pip install -r requirements.txt` (inclui o Blender 5.3 como módulo `bpy`):

```bash
# 1. OSM via Overture (release 2026-11-18.0) para data/raw/
BB=-45.725,-23.224,-45.289,-22.947
x() { python tools/overture_extract.py --theme $1 --type $2 --bbox ${4:-$BB} --out data/raw/$3.ndjson; }
x buildings building buildings
x buildings building_part building_parts
x transportation segment segments
x base land land
x base land_use land_use
x base water water
x base infrastructure infrastructure
x places place places
x addresses address addresses
x divisions division_area divisions_area -45.9,-23.4,-45.2,-22.7
x divisions division divisions_point -45.9,-23.4,-45.2,-22.7

# 2. Relevo Copernicus GLO-30
mkdir -p data/raw/dem
for n in Copernicus_DSM_COG_10_S23_00_W046_00_DEM Copernicus_DSM_COG_10_S24_00_W046_00_DEM; do
  curl -o data/raw/dem/$n.tif https://copernicus-dem-30m.s3.amazonaws.com/$n/$n.tif
done

# 3. Cadastro, texturas, mundo, chão, mapa base, modelos e exportação
python tools/build_landmarks.py
python tools/make_textures.py
python tools/build_world.py
python tools/build_ground.py
python tools/build_night.py
python tools/build_basemap.py
python blender/build_models.py
(cd web && npm run optimize-models)
python tools/export_web_data.py
```

## Créditos e licenças

- **Dados de mapa:**
  - © colaboradores do **OpenStreetMap**, licença [ODbL](https://opendatacommons.org/licenses/odbl/), via **Overture Maps Foundation**;
  - contornos complementares Google Open Buildings (CC BY 4.0) e Microsoft ML Buildings (ODbL).
- **Relevo:** Copernicus DEM GLO-30, © DLR e.V. 2010–2014 e © Airbus Defence and Space GmbH 2014–2018, fornecido no âmbito do COPERNICUS pela União Europeia e pela ESA.
- **Bibliotecas:**
  - three.js (MIT);
  - CesiumJS (Apache-2.0);
  - meshoptimizer e glTF-Transform (MIT);
  - Vite (MIT);
  - Blender/bpy (GPL), usado apenas para gerar os modelos.
- **Texturas:** geradas por código neste projeto (`tools/make_textures.py`).
- **Modelos dos monumentos:** reconstrução procedural a partir de fotografias de referência (não publicadas) e dos contornos do OSM.
