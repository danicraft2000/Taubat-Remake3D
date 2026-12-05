# Metodologia — Taubaté 3D

Este documento explica como os dados, os modelos e a cena interativa foram produzidos, quais partes são medidas e quais são estimadas, e como o projeto cabe no orçamento de um computador com 8 GB de RAM.
O relatório de localização de cada referência, com as evidências, fica em [`identificacao-geografica.md`](identificacao-geografica.md).

## 1. Princípios

1. **Nenhuma coordenada inventada.** A posição de cada monumento vem da geometria do seu objeto no OpenStreetMap. Quando não há objeto OSM, a posição vem de um contorno real de edifício mais um registro de endereço, e a referência fica marcada como **provisória**.
2. **Nada posicionado ao acaso.** Uma referência sem objeto nem registro confiável fica **pendente** e não entra na cena. É o caso das torres do SBT e da TV Band Vale.
3. **Monumentos não são blocos.** Cada monumento tem um script de modelagem próprio (`blender/monumentos/*.py`), com vãos reais, cornijas, torres, cúpulas, telhados, gradis e letreiros.
4. **O que não foi visto é declarado.** Partes sem fotografia (laterais, fundos, alturas, interiores de quadra) ficam listadas como `partes_estimadas` no cadastro e aparecem na ficha de cada monumento. Também são estimados, e declarados como tal:
   - alturas de edifícios vizinhos;
   - árvores;
   - postes.

### Vocabulário de status

| Status | Significado |
|---|---|
| `confirmada` | objeto OSM com o nome da referência, conferido com as fotos e a vizinhança |
| `confirmada_por_correspondencia` | objeto OSM sem o nome exato, identificado por correspondência inequívoca (ex.: Relógio da CTI = Edifício Félix Guisard) |
| `provisoria` | sem objeto OSM; posição tirada de um contorno real de edifício + registro de endereço; precisa de conferência |
| `pendente` | sem dados suficientes; **não posicionada** |

## 2. Fontes de dados

| Dado | Fonte | Uso |
|---|---|---|
| Edifícios, vias, uso do solo, água, infraestrutura, divisões | OpenStreetMap via **Overture Maps release 2026-11-18.0** (GeoParquet no AWS Open Data) | geometria do mundo; cada objeto mantém o ID OSM original (`w123@4` = way 123, versão 4) |
| Contornos sem cadastro OSM | Google Open Buildings (CC BY 4.0) e Microsoft ML Buildings (ODbL), também via Overture | edifícios vizinhos |
| Nomes e endereços | Overture Places e Addresses | **apenas evidência** de nome/endereço; nunca usados como posição final |
| Relevo | Copernicus DEM GLO-30 (folhas S23/S24 W046, bucket público `copernicus-dem-30m`) | terreno e serras do horizonte |
| Fotografias | enviadas pelo usuário | referência visual da modelagem; **não publicadas** no repositório (citadas só pelo nome do arquivo) |

A Overpass API, o Nominatim, os tiles do openstreetmap.org e os CDNs estavam bloqueados pela política de rede do ambiente onde o projeto foi gerado. Por isso a consulta ao OSM foi feita lendo diretamente os arquivos do Overture, com `tools/overture_extract.py` e requisições HTTP por faixa.

Há uma limitação: o Overture não redistribui nós de POI do OSM (por exemplo, um `amenity=theatre` mapeado só como ponto). As referências que poderiam estar mapeadas assim ficaram como provisórias, para conferência na Overpass.

## 3. Sistema de coordenadas

- **Geográfico:** WGS84 (lat/lon). As altitudes são ortométricas aproximadas, do DEM.
- **Local:** plano tangente Leste-Norte-Cima com origem em **lat −23,0267, lon −45,5559** (Praça Dom Epaminondas). `x` aponta para leste e `y` para norte, em metros (`tools/geo.py`, `web/src/core/geo.js`).
  - A conversão é equirretangular, com os raios de curvatura do elipsoide WGS84 na latitude média de cada ponto.
  - A 10 km da origem, o erro dessa aproximação fica abaixo de 2 cm.
- **Blender:** X = leste, Y = norte, Z = cima, com cada modelo centrado no seu ponto de ancoragem.
- **glTF e Three.js** (Y para cima): `(x, y, z)_local → (x, z, −y)`. A altura na cena é a altitude real em metros.
- **CesiumJS:** cada modelo é posicionado com `eastNorthUpToFixedFrame(lon, lat, altitude)` do seu ponto de ancoragem, sem reprojeção dos vértices.

## 4. Terreno

1. O Copernicus GLO-30 é um modelo de **superfície** (DSM): inclui parte da altura de prédios e copas. Para aproximar o terreno nu (DTM), o pipeline aplica uma abertura morfológica 3×3 (~90 m) seguida de suavização gaussiana (`tools/dem.py`). O resultado continua com resolução efetiva de ~30 m.
2. `terrain.bin` é uma grade de 10 m que cobre 15 × 9 km da área urbana, de x −8000 a 7000 e de y −6000 a 3000, em uint16 com 5 cm de precisão.
3. `horizon.bin` é uma grade de 250 m que cobre 80 × 80 km. Ela desenha as serras da Mantiqueira e do Mar no horizonte.
4. Sob os monumentos com contorno até o limite de área, o terreno é **nivelado** na cota do piso do modelo, com transição de 3 a 15 m em volta.
   - A TV Vanguarda e o Museu Mazzaropi são exceções: o modelo deles acompanha o declive original (`SEM_NIVELAR` em `tools/export_web_data.py`).
5. Na cena, o terreno é dividido em blocos de 500 m com três níveis de detalhe:
   - passo de 10 m perto da câmera;
   - passo de 20 m até 1,8 km;
   - passo de 50 m até o raio de carregamento;
   - além disso, superblocos de 2 km com passo de 100 m.

   Cada bloco tem saias verticais que escondem frestas entre níveis diferentes.

## 5. Entorno urbano (`tools/build_world.py`)

A área urbana é dividida em tiles de 500 m (28 × 16), agrupados em pacotes regionais de 4 × 4 tiles (`web/public/world/regions/*.json`). Coordenadas são relativas ao canto do tile, em decímetros.

### Edifícios vizinhos

Os contornos vêm do OSM, ou do Google/Microsoft quando o OSM não tem o edifício. Edifícios que tocam o contorno de um monumento são removidos para não duplicar o modelo.

A altura segue esta ordem de prioridade:

1. tag `height` do OSM (10 edifícios);
2. tag `building:levels` × 3,1 m + 0,8 m (104 edifícios);
3. **estimada** (102.394 edifícios), por classe, área e posição dentro ou fora do centro histórico:

| Situação | Altura estimada |
|---|---|
| industrial / galpão | 7,5–10,5 m |
| igreja sem modelo próprio | 11–15 m |
| `apartments` sem andares | 4 pavimentos (13,2 m) |
| < 45 m² | 2,7–3,2 m (edícula) |
| 45–260 m² | 1 ou 2 pavimentos (mais sobrados no centro) |
| 260–900 m² | 1–3 pavimentos |
| 900–4.000 m² | galpão de 7–11 m fora do centro; 2–3 pavimentos no centro |
| > 4.000 m² | 9–13 m |

A variação dentro de cada faixa é determinística: é um hash do ID do edifício, então a cidade é sempre a mesma.

O estilo de cada edifício (residencial, comercial com lojas no térreo, galpão, prédio alto) define:
- o tipo de telhado: quatro águas cerâmico, laje com platibanda ou telha metálica;
- a faixa do atlas de fachadas, que tem janelas, portas, vitrines e portas de enrolar.

### Vias, calçadas e uso do solo

As vias usam a classe e a largura padrão por classe do OSM (`larguras_via` no manifesto). O traçado é pintado na textura do chão com:
- asfalto;
- calçada de 1,6 m de cada lado;
- faixas centrais nas vias principais;
- calçadões de pedestres.

Parques, praças, gramados, matas, cemitérios, áreas industriais e água vêm das camadas de uso do solo e água.

### Vegetação

- **Do OSM:** 364 árvores (`natural=tree` e `tree_row`).
- **Estimadas:** 109.370 árvores.
  - distribuídas com afastamento mínimo dentro de parques, praças, matas e terrenos de escolas, cemitérios e hospitais;
  - plantadas a cada ~16 m nas calçadas de cerca de metade das ruas residenciais, terciárias e secundárias.
- As estimadas ficam fora de edifícios e do leito das vias.
- Há quatro tipos: copa larga, palmeira, ipê florido e eucalipto. A escala varia com uma semente fixa.

### Iluminação pública e mobiliário

- **Postes:** 24 do OSM e 26.304 estimados ao longo das vias. O braço do poste aponta para o eixo da rua.
  - Em vias primárias, secundárias e troncais: um poste a cada 34 m, alternando os lados.
  - Nas demais: um a cada 40 m, de um lado só.
- **Bancos, pontos de ônibus e semáforos:** somente os cadastrados no OSM. Nenhum é estimado.
- **À noite:**
  - cada poste ilumina o chão com um mapa emissivo pintado (`ground_night.jpg` ao longe, 0,5–2 m/px perto da câmera);
  - as fachadas comerciais têm vitrines acesas;
  - os monumentos têm materiais `noturno` (janelas, letreiros, relógio, refletores).

## 6. Modelagem dos monumentos (`blender/`)

- O Blender é usado como módulo Python (`bpy` 5.3), sem interface: `python blender/build_models.py [ids]`.
- **`archkit.py`** é uma biblioteca de modelagem arquitetônica procedural feita para jogo, sem booleanos. Ela gera:
  - paredes com vãos reais (recuo, ombreiras, vergas, arcos plenos, abatidos e ogivais);
  - esquadrias com caixilhos;
  - cornijas por varredura de perfil;
  - colunas e cúpulas por revolução;
  - telhados, balaústres, gradis, letreiros e torres treliçadas.
- **Cada monumento** tem um script (`blender/monumentos/*.py`). Ele parte do contorno OSM em coordenadas locais e das fotografias, e a fachada principal fica voltada para o azimute medido (`fachada_azimute`).
- **Materiais PBR** usam três mapas (albedo, normal e ORM: oclusão, rugosidade e metal), gerados por código em `tools/make_textures.py`.
  - As texturas são originais e repetíveis, com tamanho de ladrilho em metros.
  - O UV é uma projeção planar por face: metros divididos pelo ladrilho da textura, com `v` subindo a água nos telhados. Atlas de fachada, mostrador do relógio e letreiros têm UV próprio.
  - Os modelos referenciam as mesmas texturas, carregadas uma vez só no app.
- **LOD.** O modelo detalhado (LOD0) tem todos os elementos. A versão leve (LOD1) mantém só o volume, os telhados e as fachadas principais, sem esquadrias, ornamentos e gradis.
  - O app carrega o LOD1 de todos os monumentos na abertura.
  - O LOD0 é carregado sob demanda quando a câmera se aproxima.
- **Compressão.** `npm run optimize-models` (glTF-Transform + meshoptimizer) faz:
  - deduplicação e solda de vértices;
  - quantização (`KHR_mesh_quantization`);
  - `EXT_meshopt_compression`.

  Ao todo são 330 mil triângulos em LOD0 e 37 mil em LOD1, com 8,9 MB de geometria. O UV fica em `float`, porque o glTF-Transform só quantiza UV dentro de [0, 1] e as texturas repetem em metros.
- **Partes estimadas.** `index.json` registra o que o modelo estimou. `tools/export_web_data.py` soma isso ao cadastro, e o resultado aparece na ficha.

## 7. Renderização (Three.js r187)

- **Materiais:** PBR padrão (`MeshStandardMaterial`), com sombras de um sol direcional.
- **Sol:** a posição vem da data atual e da hora escolhida, com fuso −3 e equação do tempo (`sunENU` em `sky.js`).
- **Céu:** modelo físico (Rayleigh + Mie) com nuvens procedurais. O mesmo céu, dessaturado, gera o mapa de ambiente PMREM que ilumina as superfícies.
- **Calibração.** A irradiância do céu é escalada para que a razão sol:céu fique próxima da real, cerca de 8:1 com sol alto.
  - Uma exposição automática compensa a variação entre meio-dia, entardecer e noite.
  - O mesmo vale para o ganho das luzes emissivas e o limiar do bloom.
- **Noite:**
  - lua e estrelas;
  - luzes de poste e vitrines por mapa emissivo;
  - janelas e letreiros dos monumentos;
  - bloom (UnrealBloomPass) só quando escurece.
- **Neblina:** exponencial, com a cor do céu no horizonte, o que dá perspectiva aérea.
- **Profundidade invertida** (`EXT_clip_control`) com buffer de profundidade em ponto flutuante evita z-fighting entre 0,2 m e 80 km. Sem a extensão, o app usa profundidade logarítmica.
- **Sombra:** um mapa de sombra centrado no alvo da câmera, com raio proporcional à distância de visão. As bordas são alinhadas ao texel, para não tremer.
- **Pós-processamento:** render em HalfFloat com MSAA 4×, depois ACES Filmic e sRGB.

## 8. Carregamento progressivo e LOD

- **Abertura.** Carregam primeiro o manifesto, o cadastro, o relevo, o LOD1 dos monumentos e os pacotes regionais em volta da câmera. A cena só aparece quando o entorno imediato está pronto.
- **Pacotes regionais.** O app baixa pacotes dentro do raio de carregamento do perfil e descarta os distantes quando passa de 9 pacotes em memória.
- **Worker.** Os edifícios de cada tile são gerados num *Web Worker*, sem travar a interação:
  - extrusão;
  - telhados de quatro águas e oitão;
  - UVs do atlas;
  - atributos compactos de 28 bytes por vértice.

  O chão de cada tile próximo também é pintado no worker, a 0,5–2 m/px (vias, calçadas, gramados e luzes noturnas). Os arrays de CPU são liberados depois do envio à GPU.
- **Distâncias por perfil** (Baixa / Média / Alta):

| Elemento | Baixa | Média | Alta |
|---|---|---|---|
| edifícios vizinhos | 1,3 km | 2,0 km | 3,0 km |
| árvores | 500 m | 800 m | 1,3 km |
| postes, bancos e mobiliário | 260 m | 380 m | 550 m |
| chão detalhado | 700 m | 900 m | 1,2 km |
| LOD0 dos monumentos | 450 m | 700 m | 1,1 km |
| mapa de sombra | 1024² | 2048² | 4096² |

- **Instanciamento.** Árvores, postes, bancos, pontos de ônibus e semáforos são `InstancedMesh`: um *draw call* por tipo e tile.
- **Exclusão.** Árvores e mobiliário estimados que cairiam dentro do contorno de um monumento são descartados.

## 9. Orçamento de desempenho (8 GB de RAM)

- O perfil **Automático** usa `navigator.deviceMemory` e o número de núcleos:
  - 8 GB → **Média**;
  - ≤ 4 GB ou celular → **Baixa**.
- O usuário pode trocar o perfil a qualquer momento, e a escolha fica salva no navegador.
- Medições no perfil Média com renderizador por software (SwiftShader, o pior caso, em que a memória de vídeo também fica na RAM), visitando seis pontos da cidade:
  - ~200–590 *draw calls* e 0,7–1,3 milhão de triângulos por quadro;
  - até 63 mil edifícios e 5–15 mil árvores ativos;
  - heap JavaScript de **27–32 MB** após a coleta de lixo;
  - processo da página com 340–490 MB e processo de GPU com 760–920 MB;
  - **total do navegador entre 1,45 e 1,55 GB**, menos de 20 % de uma máquina de 8 GB.

  Com GPU dedicada, a parte "de GPU" vai para a memória de vídeo.
- A barra de status mostra quadros por segundo, *draw calls*, triângulos e geometrias e texturas na GPU. Ela não mostra o heap: `performance.memory` do Chrome é arredondado e quase nunca atualizado.
- Download inicial: ~16 MB, entre JS, relevo, texturas, LOD1 dos monumentos (mais o LOD0 dos que estão perto da câmera) e os pacotes em volta. O resto vem sob demanda.
- O site estático completo tem ~52 MB, incluindo os ~13 MB do CesiumJS.
- O mapa (CesiumJS, 5 MB de JS) só é baixado quando o usuário abre o modo Mapa.

## 10. Mapa (CesiumJS)

O modo Mapa não depende de serviços externos:

- **Relevo:** provedor próprio (`CustomHeightmapTerrainProvider`) que lê o mesmo `terrain.bin`.
- **Mapa base:** tiles XYZ z12–z16 desenhados por `tools/build_basemap.py` com os mesmos pacotes regionais, mais uma imagem de visão geral.
- **Conteúdo:** marcadores coloridos por status, as torres do Alto São Pedro, os nomes dos bairros e os modelos LOD1 dos monumentos na posição georreferenciada.
  - Os nomes dos monumentos aparecem de perto (< 2,6 km), ao passar o mouse e no monumento selecionado. Vistos de longe, eles se sobreporiam no centro.
  - Os modelos são carregados com `upAxis: Y` e `forwardAxis: X`, porque o glTF já está em (leste, cima, sul).
  - A iluminação fica fixa às 10h30, e um `CustomShader` desliga o brilho noturno (vitrais, letreiros, janelas) dos materiais.
  - A imagem de visão geral tem moldura transparente: o Cesium estica a borda da imagem além do seu retângulo.
- **Navegação:** clicar num marcador abre a ficha, e "Explorar em 3D" leva à mesma posição na cena Three.js.

## 11. Limitações conhecidas

- O relevo tem resolução efetiva de ~30 m e é derivado de um DSM. Taludes, muros de arrimo e escadarias não aparecem no terreno.
- As alturas dos edifícios vizinhos são estimadas em mais de 99 % dos casos, e as fachadas vêm de um atlas genérico.
- Teatro Metrópole e Prefeitura estão em **posição provisória**: não há objeto OSM com o nome.
- As torres do SBT e da TV Band Vale estão **pendentes**: não há dados que permitam posicioná-las.
- As emissoras das 12 torres do Alto São Pedro não foram identificadas uma a uma.
- Museu Mazzaropi, Câmara Municipal e Avenida do Povo foram modelados sem fotografias de referência, a partir do contorno OSM e da tipologia. Suas fichas listam as partes estimadas.
