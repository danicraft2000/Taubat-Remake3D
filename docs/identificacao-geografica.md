# Identificação geográfica — Taubaté 3D

Gerado em 2026-12-05 por `tools/build_landmarks.py` a partir de `tools/landmarks_spec.py`.

## Fontes e método

- **OpenStreetMap** (© colaboradores do OSM, ODbL) obtido do **Overture Maps release 2026-11-18.0** (GeoParquet no AWS Open Data), que preserva o ID original de cada objeto OSM. **A Overpass API e o Nominatim estavam bloqueados pela política de rede do ambiente**, por isso a consulta foi feita por leitura direta dos arquivos (`tools/overture_extract.py`). Limitação: o Overture não redistribui nós de POI do OSM (ex.: `amenity=theatre` sem edifício), então referências mapeadas só como nó podem existir no OSM e não aparecer aqui — elas estão marcadas como provisórias para conferência na Overpass.
- **Registros POI** (Overture Places: Meta/Microsoft/Foursquare) usados apenas como evidência de nome e endereço — as coordenadas desses registros às vezes estão deslocadas e **nunca** são usadas como posição final de um edifício.
- **Altitude do terreno**: Copernicus DEM GLO-30 com filtro morfológico para remover prédios/árvores (aprox. DTM).
- Cada passo do roteiro foi seguido: busca por nome no OSM → identificação do objeto → nome oficial → lat/lon calculada da geometria → endereço pelas vias OSM e registros POI → verificação de vizinhança → comparação com as fotos → grau de confiança.

Sistema local do mundo 3D: plano tangente com origem em lat -23.0267, lon -45.5559 (Praça Dom Epaminondas).

## Resumo

| # | Referência | Status | Confiança | OSM | Lat, Lon | Alt. (m) | Bairro |
|---|---|---|---|---|---|---|---|
| 1 | Mercado Municipal | ✅ confirmada | alta | [way 472390109](https://www.openstreetmap.org/way/472390109) | -23.027445, -45.553565 | 576 | Centro |
| 2 | Catedral São Francisco das Chagas | ✅ confirmada | alta | [way 679362332](https://www.openstreetmap.org/way/679362332) | -23.026689, -45.555901 | 583 | Centro |
| 3 | Santuário Santa Terezinha | ✅ confirmada | alta | [way 472390099](https://www.openstreetmap.org/way/472390099) | -23.031841, -45.560789 | 588 | Centro |
| 4 | Fábricas da CTI | ✅ confirmada | alta | [way 543912605](https://www.openstreetmap.org/way/543912605) | -23.026940, -45.566866 | 583 | Centro |
| 5 | Teatro Metrópole | ⚠️ provisória | média | — (contorno não OSM) | -23.025998, -45.555010 | 583 | Centro |
| 6 | Convento Santa Clara | ✅ confirmada | alta | [way 1148080882](https://www.openstreetmap.org/way/1148080882) | -23.020631, -45.551463 | 581 | Centro |
| 7 | Parque do Itaim | ✅ confirmada | alta | [way 325368108](https://www.openstreetmap.org/way/325368108) | -23.037292, -45.533842 | 627 | Itaim |
| 8 | Alto do Cristo | ✅ confirmada | alta | [node 5077763433](https://www.openstreetmap.org/node/5077763433) | -23.035967, -45.546484 | 667 | Alto de São Pedro |
| 9 | Estátua Monteiro Lobato | ✅ confirmada | alta | [node 11780378334](https://www.openstreetmap.org/node/11780378334) | -23.037682, -45.559693 | 606 | Centro |
| 10 | Havan | ✅ confirmada | média | [way 479940216](https://www.openstreetmap.org/way/479940216) | -23.021931, -45.551719 | 572 | Centro |
| 11 | Taubaté Shopping | ✅ confirmada | alta | [way 505412781](https://www.openstreetmap.org/way/505412781) | -23.024114, -45.581835 | 566 | Barranco |
| 12 | Prefeitura | ⚠️ provisória | baixa | — (contorno não OSM) | -23.030800, -45.565711 | 586 | Centro |
| 13 | Terminal Rodoviário de Taubaté | ✅ confirmada | média | [way 479940212](https://www.openstreetmap.org/way/479940212) | -23.020107, -45.536027 | 582 | Cavarucanguera |
| 14 | Museu Monteiro Lobato | ✅ confirmada | alta | [way 480748834](https://www.openstreetmap.org/way/480748834) | -23.021902, -45.564860 | 584 | Monção |
| 15 | Relógio da CTI | ✅ confirmada (correspondência) | média | [way 245064623](https://www.openstreetmap.org/way/245064623) | -23.026003, -45.565703 | 580 | Centro |
| 16 | Via Vale Shopping | ✅ confirmada | alta | [way 543551975](https://www.openstreetmap.org/way/543551975) | -23.054209, -45.604473 | 599 | Quiririm |
| 17 | TV Vanguarda | ✅ confirmada | alta | [way 471255082](https://www.openstreetmap.org/way/471255082) | -23.036019, -45.545958 | 670 | Alto de São Pedro |
| 18 | Museu Mazzaropi | ✅ confirmada | alta | [way 363289192](https://www.openstreetmap.org/way/363289192) | -23.045249, -45.528968 | 587 | Itaim |
| 19 | Câmara Municipal de Taubaté | ✅ confirmada | alta | [way 1354037012](https://www.openstreetmap.org/way/1354037012) | -23.031740, -45.568692 | 576 | Independência |
| 20 | Avenida do Povo | ✅ confirmada | alta | [way 473910486](https://www.openstreetmap.org/way/473910486) | -23.032039, -45.567559 | 581 | Centro |
| 21 | Torres retransmissoras do Alto São Pedro | ✅ 12 torres OSM | posições: alta; emissoras: ver tabela | nós OSM | ver abaixo | — | Alto de São Pedro |

**Não posicionadas (pendentes):** SBT — nenhum objeto OSM ou registro POI com o nome no Alto São Pedro; TV Band Vale — único registro encontrado é o escritório no Taubaté Shopping (Av. Charles Schnneider, 1700), não a torre.

## Fichas

### Mercado Municipal — Mercado Municipal de Taubaté

- **ID:** `mercado-municipal` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 472390109 v7](https://www.openstreetmap.org/way/472390109) — nome no OSM: *Mercado Municipal de Taubaté*, outbuilding/roof
- **Coordenadas:** -23.0274453, -45.5535655 · altitude do terreno ≈ 576 m · local (239.3, -82.5) m
- **Planta:** 7217 m², 137.9 × 76.5 m, eixo maior a 134.6°
- **Fachada principal:** azimute 44.6° — aresta do contorno voltada para Praça Doutora Paula de Toledo (via OSM)
- **Endereço (vias OSM):** Praça Doutora Paula de Toledo (40 m), Rua Newton Câmara Leal Barros (40 m), Rua Coronel Jordão (50 m), Rua Doutor Rebouças de Carvalho (57 m) · bairro Centro · 2º Subdistrito
- Registro POI: *Mercado Municipal de Taubaté* — Praça Dr. Paula de Tolêdo, 50 (conf. 0.976, ponto a 12 m do marco)
- **Fotos do usuário:** `1000000497.jpg` (Mercado Municipal — cobertura metálica azul escalonada, bancas de frutas); `1000000498.jpg` (Mercado Municipal — fachada art déco com letreiro 'MERCADO MUNICIPAL')
  - OSM w472390109 'Mercado Municipal de Taubaté' (building=roof, 7.217 m²) — cobertura coerente com a foto da estrutura metálica azul.
  - Registro POI 'Mercado Municipal de Taubaté', Praça Dr. Paula de Tolêdo, 50 — o polígono OSM faz frente para a Praça Doutora Paula de Toledo.
- **Partes estimadas:** fachadas voltadas para as ruas Coronel Jordão e Bispo Rodovalho (sem foto); posição exata da fachada art déco ao longo da frente da praça

### Catedral São Francisco das Chagas — Catedral de São Francisco das Chagas

- **ID:** `catedral-sao-francisco-das-chagas` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 679362332 v6](https://www.openstreetmap.org/way/679362332) — nome no OSM: *Catedral de São Francisco das Chagas*, religious/cathedral
- Relacionado: [way 625064859](https://www.openstreetmap.org/way/625064859) *Praça Dom Epaminondas*
- **Coordenadas:** -23.0266888, -45.5559010 · altitude do terreno ≈ 583 m · local (-0.1, 1.2) m
- **Planta:** 906 m², 53.3 × 29.4 m, eixo maior a 36.1°
- **Fachada principal:** azimute 36.1° — aresta voltada para Praça Dom Epaminondas (https://www.openstreetmap.org/way/625064859); fachada numa extremidade do eixo maior (igreja)
- **Endereço (vias OSM):** Rua Sacramento (18 m), Rua Carneiro de Souza (41 m), Rua Duque de Caxias (45 m) · bairro Centro · 2º Subdistrito
- Registro POI: *Catedral Diocesana De Taubaté* — r 070, R. Carneiro de Souza, 136 (conf. 0.982, ponto a 42 m do marco)
- Registro POI: *Catedral São Francisco das Chagas* — Praça Dom Epaminondas, 30 (conf. 0.989, ponto a 10 m do marco)
- **Fotos do usuário:** `1000000499.jpg` (Catedral de São Francisco das Chagas — fachada amarela, duas torres com cúpulas)
  - OSM w679362332 'Catedral de São Francisco das Chagas' (building=cathedral, 906 m²).
  - Junto à Praça Dom Epaminondas (OSM w625064859); registro POI 'Praça Dom Epaminondas, 30'.
- **Partes estimadas:** fachada posterior e abside (foto mostra fachada e lateral esquerda)

### Santuário Santa Terezinha — Santuário Diocesano de Santa Teresinha

- **ID:** `santuario-santa-teresinha` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 472390099 v4](https://www.openstreetmap.org/way/472390099) — nome no OSM: *Santuário Santa Teresinha*, religious/church
- Relacionado: [way 472390095](https://www.openstreetmap.org/way/472390095) *Praça Santa Terezinha*
- **Coordenadas:** -23.0318412, -45.5607894 · altitude do terreno ≈ 588 m · local (-501.2, -569.4) m
- **Planta:** 500 m², 47.8 × 11.7 m, eixo maior a 137.3°
- **Fachada principal:** azimute 317.3° — aresta voltada para Praça Santa Terezinha (https://www.openstreetmap.org/way/472390095); fachada numa extremidade do eixo maior (igreja)
- **Endereço (vias OSM):** Praça Santa Terezinha (14 m), Rua Marechal Floriano Peixoto (54 m), Rua Doutor Pedro Costa (55 m), Rua Quintino Bocaiuva (57 m) · bairro Centro · 1º Subdistrito
- Registro POI: *Santuário Diocesano de Santa Teresinha* — Praça Santa Terezinha (conf. 0.987, ponto a 10 m do marco)
- **Fotos do usuário:** `1000000500.jpg` (Santuário de Santa Teresinha — neogótico branco com pináculos)
  - OSM w472390099 'Santuário Santa Teresinha' (building=church).
  - Na Praça Santa Terezinha (OSM w472390095); registro POI 'Praça Santa Terezinha'.
- **Partes estimadas:** lado direito e fundos (a foto mostra fachada e lateral esquerda); fachada assumida voltada para a praça (noroeste)

### Fábricas da CTI — Companhia Taubaté Industrial (CTI)

- **ID:** `fabricas-cti` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 543912605 v5](https://www.openstreetmap.org/way/543912605) — nome no OSM: *Companhia Taubaté Industrial*, industrial/industrial
- **Coordenadas:** -23.0269395, -45.5668658 · altitude do terreno ≈ 583 m · local (-1124.0, -26.5) m
- **Planta:** 12114 m², 143.0 × 126.4 m, eixo maior a 61.5°
- **Fachada principal:** azimute 330.8° — aresta do contorno voltada para Rua Benjamin Constant (via OSM)
- **Endereço (vias OSM):** Rua Benjamin Constant (57 m), Rua Padre Diogo Antônio Feijó (70 m) · bairro Centro · 1º Subdistrito
- **Fotos do usuário:** `1000000501.jpg` (Fábrica da CTI — fachada de tijolos com portão central e placa 'Taubaté')
  - OSM w543912605 'Companhia Taubaté Industrial' (building=industrial, 12.114 m²).
  - Quadra entre Rua Benjamin Constant, Av. Tiradentes, Rua Padre Diogo Antônio Feijó e Praça Félix Guisard.
- **Partes estimadas:** qual trecho da quadra corresponde à fachada da foto (assumido: frente da Rua Benjamin Constant); coberturas (sheds) e fachadas não fotografadas

### Teatro Metrópole — Teatro Metrópole

- **ID:** `teatro-metropole` · **Status:** ⚠️ provisória · **Confiança:** média
- **Contorno (não OSM):** Google Open Buildings (ODbL-1.0), id Overture `225a91a6-bbbc-4323-929d-6c327e3970ab`
- **Coordenadas:** -23.0259977, -45.5550104 · altitude do terreno ≈ 583 m · local (91.2, 77.8) m
- **Planta:** 461 m², 23.4 × 22.9 m, eixo maior a 131.4°
- **Fachada principal:** azimute 311.4° — aresta do contorno voltada para Rua Duque de Caxias (via OSM)
- **Endereço (vias OSM):** Rua Duque de Caxias (12 m), Rua Bispo Rodovalho (16 m), Rua Doutor Pedro Costa (59 m), Rua Marquês do Herval (62 m) · bairro Centro · 2º Subdistrito
- Registro POI: *Teatro Metrópole Taubaté* — Rua Duque de Caxias, 312 (conf. 0.969, ponto a 32 m do marco)
- **Fotos do usuário:** `1000000502.jpg` (Teatro Metrópole — sobrado eclético vermelho e branco, nº 312, calçadão)
  - Registro POI 'Teatro Metrópole Taubaté', Rua Duque de Caxias, 312 — a foto mostra o número 312 na fachada e o calçadão.
  - OSM confirma a Rua Duque de Caxias como via de pedestres (calçadão) no ponto.
  - Não há edifício com o nome no OSM (camadas disponíveis). Contorno usado: edifício real (Google Open Buildings) com 22,9 m de frente para o calçadão.
- **Partes estimadas:** profundidade do edifício e fundos
- **Pendências:** Confirmar no OSM/Overpass (amenity=theatre) ou enviar foto aérea/mapa do lote.

### Convento Santa Clara — Convento de Santa Clara

- **ID:** `convento-santa-clara` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 1148080882 v1](https://www.openstreetmap.org/way/1148080882) — nome no OSM: *Igreja Santa Clara*, religious/church
- Relacionado: [relation 15514062](https://www.openstreetmap.org/relation/15514062) *Convento Santa Clara*
- **Coordenadas:** -23.0206314, -45.5514627 · altitude do terreno ≈ 581 m · local (454.9, 672.1) m
- **Planta:** 788 m², 49.7 × 17.0 m, eixo maior a 26.8°
- **Fachada principal:** azimute 206.8° — aresta voltada para área OSM w479940214 (https://www.openstreetmap.org/way/479940214); fachada numa extremidade do eixo maior (igreja)
- **Endereço (vias OSM):** — · bairro Centro · 2º Subdistrito
- Registro POI: *Convento Santa Clara* — Praça Anchieta (conf. 0.977, ponto a 59 m do marco)
- **Fotos do usuário:** `1000000503.jpg` (Convento Santa Clara — igreja branca com rosácea e três arcos)
  - OSM r15514062 'Convento Santa Clara' (building=monastery) e w1148080882 'Igreja Santa Clara' (building=church).
  - Registro POI 'Convento Santa Clara', Praça Anchieta.
- **Partes estimadas:** orientação da fachada (assumida para o largo a sudoeste); alas do convento atrás da igreja

### Parque do Itaim — Parque Municipal Vale do Itaim

- **ID:** `parque-vale-do-itaim` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 325368108 v8](https://www.openstreetmap.org/way/325368108) — nome no OSM: *Parque Vale do Itaim*, park/park
- **Coordenadas:** -23.0372922, -45.5338423 · altitude do terreno ≈ 627 m · local (2260.9, -1173.0) m
- **Portal (estimado):** -23.0372922, -45.5338423, frente para azimute 15.7° — cruzamento da via de acesso com o limite OSM do parque, junto ao endereço R. José de Lima, 450
- **Planta:** 2062866 m², 2348.1 × 1419.3 m, eixo maior a 42.2°
- **Endereço (vias OSM):** Rua José de Lima (5 m), Estrada Municipal dos Remédios (23 m), Avenida São Pedro (58 m) · bairro Itaim · 2º Subdistrito
- Registro POI: *Parque Vale do Itaim* — R. José de Lima, 450 (conf. 0.982, ponto a 5 m do marco)
- Registro POI: *Parque do Itaim* — Estr. Mun. Prof. Dr. José Luís Cembraneli, 2775 (conf. 0.976, ponto a 1666 m do marco)
- **Fotos do usuário:** `1000000504.jpg` (Parque Municipal Vale do Itaim — portal amarelo e branco com arcos)
  - OSM w325368108 'Parque Vale do Itaim' (leisure=park, ~206 ha).
  - Registro POI 'Parque Vale do Itaim', R. José de Lima, 450 — a 4,5 m do limite do parque, onde uma via de acesso entra no parque (portal).
- **Partes estimadas:** posição exata do portal (cruzamento da via de acesso com o limite do parque)

### Alto do Cristo — Cristo Redentor — Praça do Cristo Redentor (Alto São Pedro)

- **ID:** `alto-do-cristo` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [node 5077763433 v1](https://www.openstreetmap.org/node/5077763433) — nome no OSM: *(sem nome)*, pedestrian/viewpoint
- Relacionado: [way 214343836](https://www.openstreetmap.org/way/214343836) *Praça do Cristo Redentor de Taubaté*
- **Coordenadas:** -23.0359665, -45.5464845 · altitude do terreno ≈ 667 m · local (965.1, -1026.2) m
- **Endereço (vias OSM):** Avenida Coronel Francisco Gomes Vieira (28 m), Rua José Benedito Santana (38 m), Rua Marechal Humberto de Alencar Castelo Branco (47 m), Rua Marechal Rondon (47 m) · bairro Alto de São Pedro · 2º Subdistrito
- **Fotos do usuário:** `1000000505.jpg` (Alto do Cristo — Cristo Redentor sobre base cilíndrica envidraçada)
  - OSM w214343836 'Praça do Cristo Redentor de Taubaté' (leisure=park) e nó de mirante n5077763433 dentro da praça.
  - Bairro Alto de São Pedro — o mesmo morro das torres de transmissão.
- **Partes estimadas:** altura da estátua e da base (sem cota nos dados); posição da estátua = nó de mirante OSM

### Estátua Monteiro Lobato — Estátua de Monteiro Lobato

- **ID:** `estatua-monteiro-lobato` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [node 11780378334 v1](https://www.openstreetmap.org/node/11780378334) — nome no OSM: *Monteiro Lobato*, pedestrian/artwork
- **Coordenadas:** -23.0376816, -45.5596929 · altitude do terreno ≈ 606 m · local (-388.8, -1216.2) m
- **Fachada principal:** azimute 350.4° — voltada para Avenida dos Bandeirantes (via OSM)
- **Endereço (vias OSM):** Avenida dos Bandeirantes (18 m), Avenida Saudade (18 m), Avenida Juscelino Kubitschek de Oliveira (25 m), Rodovia Presidente Dutra (51 m) · bairro Centro · 1º Subdistrito
- **Fotos do usuário:** `1000000506.jpg` (Estátua de Monteiro Lobato com a boneca Emília)
  - OSM n11780378334 tourism=artwork 'Monteiro Lobato', no entroncamento da Av. dos Bandeirantes, Av. Saudade e Av. Juscelino Kubitschek, junto à Via Dutra.
  - Há outro nó artwork sem nome a 175 m (n11780378335) — não modelado por falta de referência.
- **Partes estimadas:** altura total (estimada pela foto); orientação (assumida para a Av. dos Bandeirantes)

### Havan — Havan Taubaté

- **ID:** `havan` · **Status:** ✅ confirmada · **Confiança:** média
- **OSM:** [way 479940216 v5](https://www.openstreetmap.org/way/479940216) — nome no OSM: *Havan*, commercial/commercial
- **Coordenadas:** -23.0219311, -45.5517188 · altitude do terreno ≈ 572 m · local (428.6, 528.1) m
- **Planta:** 2234 m², 53.5 × 45.6 m, eixo maior a 41.2°
- **Fachada principal:** azimute 318.9° — aresta do contorno voltada para Rua Visconde do Rio Branco (via OSM)
- **Endereço (vias OSM):** Rua Visconde do Rio Branco (39 m), Rua Gastão Camara Leal (46 m), Rua Duque de Caxias (47 m), Rua Doutor Gastão Câmara Leal (53 m) · bairro Centro · 2º Subdistrito
- Registro POI: *Havan* — Avenida Dom Pedro I, 7101 (conf. 0.952, ponto a 6473 m do marco)
- Registro POI: *Havan* — Praça Monsenhor Silva Barros, 16 - Centro (conf. 0.79, ponto a 1389 m do marco)
- **Fotos do usuário:** `1000000507.jpg` (Havan — fachada neoclássica branca com frontão e colunas)
  - OSM w479940216 'Havan' (building=commercial, 2.234 m²) no Centro.
  - Registro POI 'Havan', Praça Monsenhor Silva Barros, 16 — essa praça fica a 165 m do edifício OSM (o ponto do POI está geocodificado errado, mas o endereço coincide).
  - Há um segundo registro POI 'Havan' na Av. Dom Pedro I, 7101 (junto ao Via Vale), sem edifício no OSM.
- **Partes estimadas:** fachadas laterais e fundos; lado da fachada principal (assumido: Rua Visconde do Rio Branco)
- **Pendências:** Confirmar se a foto é da loja do Centro (OSM) ou de outra unidade.

### Taubaté Shopping — Taubaté Shopping Center

- **ID:** `taubate-shopping` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 505412781 v2](https://www.openstreetmap.org/way/505412781) — nome no OSM: *(sem nome)*, commercial/retail
- Relacionado: [way 124616653](https://www.openstreetmap.org/way/124616653) *Taubaté Shopping*
- Relacionado: [way 879059097](https://www.openstreetmap.org/way/879059097) **
- **Coordenadas:** -23.0241136, -45.5818347 · altitude do terreno ≈ 566 m · local (-2658.4, 286.4) m
- **Planta:** 31120 m², 240.1 × 171.3 m, eixo maior a 53.5°
- **Fachada principal:** azimute 172.0° — aresta do contorno voltada para Avenida Charles Schneider (via OSM)
- **Endereço (vias OSM):** — · bairro Barranco · 1º Subdistrito
- Registro POI: *Taubaté Shopping Center* — Avenida Charles Schnneider, 1700 (conf. 0.996, ponto a 21 m do marco)
- **Fotos do usuário:** `1000000508.jpg` (Taubaté Shopping — fachada laranja/tijolo com pano de vidro verde)
  - OSM w124616653 landuse=retail 'Taubaté Shopping' contendo o edifício w505412781 (31.120 m²).
  - Registro POI 'Taubaté Shopping Center', Av. Charles Schnneider, 1700.
- **Partes estimadas:** volumetria interna, alturas e fachadas não fotografadas

### Prefeitura — Prefeitura Municipal de Taubaté (Palácio Bom Conselho)

- **ID:** `prefeitura` · **Status:** ⚠️ provisória · **Confiança:** baixa
- **Contorno (não OSM):** Google Open Buildings (ODbL-1.0), id Overture `4e5f548b-f9cb-4736-bf57-09aa3debdee4`
- **Coordenadas:** -23.0308004, -45.5657107 · altitude do terreno ≈ 586 m · local (-1005.6, -454.1) m
- **Planta:** 754 m², 32.2 × 27.0 m, eixo maior a 147.0°
- **Fachada principal:** azimute 57.0° — aresta do contorno voltada para Avenida Tiradentes (via OSM)
- **Endereço (vias OSM):** Avenida Tiradentes (24 m), Rua Silva Jardim (66 m) · bairro Centro · 1º Subdistrito
- Registro POI: *Prefeitura Municipal de Taubaté* — Av. Tiradentes, 520 (conf. 0.994, ponto a 39 m do marco)
- Registro POI: *Prefeitura Municipal de Taubaté* — Alameda Nair Unger Siqueira, 628 (conf. 0.637, ponto a 5066 m do marco)
- Registro POI: *Prefeitura Municipal de Taubaté* — Rua João Botossi, 151 (conf. 0.502, ponto a 5681 m do marco)
- Registro POI: *Prefeitura Municipal de Taubaté* — Rua Belmiro das Chagas, 100 (conf. 0.66, ponto a 1891 m do marco)
- Registro POI: *Prefeitura Municipal de Taubaté* — Praça Doutor Paula de Toledo, 50 (conf. 0.543, ponto a 1355 m do marco)
- Registro POI: *Prefeitura Municipal de Taubaté* — Rua Doutor Pedro Costa, 164 (conf. 0.428, ponto a 1247 m do marco)
- **Fotos do usuário:** `1000000509.jpg` (Prefeitura — edifício colonial azul e branco com varandas)
  - Registro POI 'Prefeitura Municipal de Taubaté', Av. Tiradentes, 520 (confiança 0,99).
  - Não há edifício com o nome no OSM (camadas disponíveis). Contorno provisório: edifício real (Google Open Buildings, 754 m²) com frente para a Av. Tiradentes, o mais próximo do registro.
- **Partes estimadas:** planta, fundos e pátio interno
- **Pendências:** Confirmar qual edifício do quarteirão é o da foto (há outro contorno de 3.505 m² a 54 m).

### Terminal Rodoviário de Taubaté — Terminal Rodoviário de Taubaté (Rodoviária Nova)

- **ID:** `terminal-rodoviario` · **Status:** ✅ confirmada · **Confiança:** média
- **OSM:** [way 479940212 v5](https://www.openstreetmap.org/way/479940212) — nome no OSM: *Terminal Rodoviário Intermunicipal - Rodoviária Nova*, transit/bus_station
- Relacionado: [way 480748833](https://www.openstreetmap.org/way/480748833) *Terminal Rodoviário Urbano de Passageiros de Taubaté João Francisco dos Santos*
- **Coordenadas:** -23.0201072, -45.5360270 · altitude do terreno ≈ 582 m · local (2037.1, 730.1) m
- **Planta:** 10294 m², 147.4 × 70.7 m, eixo maior a 13.9°
- **Fachada principal:** azimute 284.2° — aresta do contorno voltada para Rua Benedito ds Silveira Morais (via OSM)
- **Endereço (vias OSM):** Rua Benedito ds Silveira Morais (44 m), Rua Lydia Rudner Schimit (52 m) · bairro Cavarucanguera · 2º Subdistrito
- Registro POI: *Rodoviária Nova* — s/ endereço (conf. 0.899, ponto a 19 m do marco)
- **Fotos do usuário:** `1000000510.jpg` (Terminal Rodoviário de Taubaté — cobertura em treliça espacial e testeira azul)
  - OSM w479940212 'Terminal Rodoviário Intermunicipal - Rodoviária Nova' (amenity=bus_station, 147×71 m).
  - Alternativa: OSM w480748833 'Terminal Rodoviário Urbano de Passageiros de Taubaté João Francisco dos Santos' (Rodoviária Velha).
  - A testeira da foto diz 'TERMINAL RODOVIÁRIO DE TAUBATÉ' (sem 'Urbano'), por isso a escolha da Rodoviária Nova.
- **Partes estimadas:** posição da cobertura dentro da área do terminal; fachada principal (assumida para a via principal)
- **Pendências:** Confirmar se a foto é da Rodoviária Nova ou da Rodoviária Velha (urbana).

### Museu Monteiro Lobato — Museu Histórico, Folclórico e Pedagógico Monteiro Lobato (Sítio do Picapau Amarelo)

- **ID:** `museu-monteiro-lobato` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 480748834 v3](https://www.openstreetmap.org/way/480748834) — nome no OSM: *Museu Monteiro Lobato*, entertainment/None
- Relacionado: [way 665724964](https://www.openstreetmap.org/way/665724964) *Museu Histórico Folclórico e Pedagógico Monteiro Lobato*
- **Coordenadas:** -23.0219022, -45.5648604 · altitude do terreno ≈ 584 m · local (-918.5, 531.3) m
- **Planta:** 1979 m², 49.9 × 41.4 m, eixo maior a 39.9°
- **Fachada principal:** azimute 129.9° — aresta voltada para Museu Histórico Folclórico e Pedagógico Monteiro Lobato (https://www.openstreetmap.org/way/665724964)
- **Endereço (vias OSM):** Rua Principe Escamado (44 m), Rua Visconde de Sabugosa (51 m), Avenida Campinas (62 m), Rua Marquês de Rabico (67 m) · bairro Monção · 1º Subdistrito
- Registro POI: *Sítio do Pica-Pau Amarelo* — Avenida Monteiro Lobato, S/N (conf. 0.939, ponto a 29 m do marco)
- Registro POI: *Museu Monteiro Lobato* — Av. Monteiro Lobato, s/n (conf. 0.922, ponto a 25 m do marco)
- Registro POI: *Sítio do Pica-Pau Amarelo* — Avenida Monteiro Lobato, S/N (conf. 0.797, ponto a 477 m do marco)
- **Fotos do usuário:** `1000000511.jpg` (Museu Monteiro Lobato (Sítio do Picapau Amarelo) — casarão branco térreo e cruzeiro)
  - OSM w480748834 'Museu Monteiro Lobato' dentro da área w665724964 'Museu Histórico Folclórico e Pedagógico Monteiro Lobato'.
  - Registro POI 'Museu Monteiro Lobato', Av. Monteiro Lobato, s/n.
- **Partes estimadas:** alas em torno do pátio (o contorno OSM é um retângulo de 50×41 m); orientação da fachada (assumida para o jardim do museu, onde fica o cruzeiro)

### Relógio da CTI — Torre do Relógio da CTI (Edifício Félix Guisard)

- **ID:** `relogio-cti` · **Status:** ✅ confirmada (correspondência) · **Confiança:** média
- **OSM:** [way 245064623 v4](https://www.openstreetmap.org/way/245064623) — nome no OSM: *Edifício Félix Guisard*, civic/public, 10 pavimentos
- Relacionado: [way 894387461](https://www.openstreetmap.org/way/894387461) **
- **Coordenadas:** -23.0260025, -45.5657028 · altitude do terreno ≈ 580 m · local (-1004.8, 77.2) m
- **Planta:** 74 m², 13.0 × 6.0 m, eixo maior a 169.7°
- **Fachada principal:** azimute 259.9° — aresta do contorno voltada para Praça Félix Guisard (via OSM)
- **Endereço (vias OSM):** Rua dos Operários (12 m), Praça Félix Guisard (14 m), Avenida Nove de Julho (16 m), Rua Armando Sales de Oliveira (39 m) · bairro Centro · 1º Subdistrito
- Registro POI: *CTI Torre do Relógio* — Praça Felix Guisard (conf. 0.774, ponto a 36 m do marco)
- **Fotos do usuário:** `1000000512.jpg` (Relógio da CTI — torre amarela com relógios no topo)
  - OSM w245064623 'Edifício Félix Guisard' (building=civic, 10 pavimentos, planta estreita 13×6 m) — torre compatível com a foto.
  - Registro POI 'CTI Torre do Relógio', Praça Félix Guisard, a 29 m do edifício.
- **Partes estimadas:** mostradores do relógio nas 4 faces (a foto mostra 2); altura (10 pavimentos ≈ 36 m + coroamento)
- **Pendências:** O nome no OSM é 'Edifício Félix Guisard'; confirmar que é a torre do relógio.

### Via Vale Shopping — Via Vale Garden Shopping

- **ID:** `via-vale-garden-shopping` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 543551975 v4](https://www.openstreetmap.org/way/543551975) — nome no OSM: *Via Vale Garden Shopping*, commercial/None
- **Coordenadas:** -23.0542085, -45.6044729 · altitude do terreno ≈ 599 m · local (-4978.3, -3046.4) m
- **Planta:** 32347 m², 248.3 × 141.4 m, eixo maior a 152.7°
- **Fachada principal:** azimute 332.3° — aresta do contorno voltada para Avenida Dom Pedro I (via OSM)
- **Endereço (vias OSM):** — · bairro Quiririm · 
- Registro POI: *Via Vale Garden Shopping* — Av. Dom Pedro I, 7181 (conf. 0.997, ponto a 124 m do marco)
- **Fotos do usuário:** `1000000513.jpg` (Via Vale Garden Shopping — letreiro vermelho '♥TAUBATÉ')
  - OSM w543551975 'Via Vale Garden Shopping' (32.347 m²).
  - Registro POI 'Via Vale Garden Shopping', Av. Dom Pedro I, 7181.
- **Partes estimadas:** posição do letreiro '♥TAUBATÉ' na entrada; fachadas não fotografadas

### TV Vanguarda — TV Vanguarda — estação transmissora (Alto São Pedro)

- **ID:** `tv-vanguarda` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 471255082 v11](https://www.openstreetmap.org/way/471255082) — nome no OSM: *TV Vanguarda*
- Relacionado: [node 8907256655](https://www.openstreetmap.org/node/8907256655) **
- **Coordenadas:** -23.0360185, -45.5459578 · altitude do terreno ≈ 670 m · local (1019.1, -1032.0) m
- **Planta:** 530 m², 25.7 × 23.6 m, eixo maior a 157.4°
- **Fachada principal:** azimute 67.4° — aresta do contorno voltada para Rua Maria Francisca Marcondes (via OSM)
- **Endereço (vias OSM):** Rua Maria Francisca Marcondes (20 m), Rua Marechal Rondon (23 m), Rua José Benedito Santana (49 m), Rua Marechal Humberto de Alencar Castelo Branco (55 m) · bairro Alto de São Pedro · 2º Subdistrito
- **Fotos do usuário:** `1000000330.png` (TV Vanguarda — torre de transmissão laranja/branca e muro com letreiro 'VANGUARDA')
  - OSM w471255082 'TV Vanguarda' no Alto de São Pedro, com a torre de comunicação OSM n8907256655 junto ao lote.
  - A foto (Street View) mostra a torre com a base 'VANGUARDA' atrás de muro — compatível.
- **Partes estimadas:** altura da torre (sem tag height no OSM)

### Museu Mazzaropi — Museu Mazzaropi

- **ID:** `museu-mazzaropi` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 363289192 v3](https://www.openstreetmap.org/way/363289192) — nome no OSM: *Museu Mazzaropi*, entertainment/None
- **Coordenadas:** -23.0452490, -45.5289678 · altitude do terreno ≈ 587 m · local (2760.4, -2054.2) m
- **Planta:** 996 m², 62.1 × 16.1 m, eixo maior a 174.7°
- **Fachada principal:** azimute 264.7° — aresta do contorno voltada para Estrada Municipal Amácio Mazzaropi (via OSM)
- **Endereço (vias OSM):** Estrada Municipal Amácio Mazzaropi (37 m) · bairro Itaim · 1º Subdistrito
- Registro POI: *Museu Mazzaropi* — Estr. Amácio Mazaropi, 249 (conf. 0.996, ponto a 12 m do marco)
- **Fotos do usuário:** nenhuma — modelo será de baixa fidelidade até receber referências.
  - OSM w363289192 'Museu Mazzaropi' (62×16 m).
  - Registro POI 'Museu Mazzaropi', Estr. Amácio Mazzaropi, 249.
- **Partes estimadas:** toda a arquitetura (sem referência fotográfica)
- **Pendências:** Sem foto: enviar fotos da fachada para modelagem fiel.

### Câmara Municipal de Taubaté — Câmara Municipal de Taubaté

- **ID:** `camara-municipal` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 1354037012 v1](https://www.openstreetmap.org/way/1354037012) — nome no OSM: *Câmara Municipal de Taubaté*, civic/public
- **Coordenadas:** -23.0317397, -45.5686923 · altitude do terreno ≈ 576 m · local (-1311.2, -558.1) m
- **Planta:** 1608 m², 55.8 × 39.8 m, eixo maior a 136.8°
- **Fachada principal:** azimute 52.5° — aresta do contorno voltada para Avenida Professor Walter Thaumaturgo (via OSM)
- **Endereço (vias OSM):** Avenida Professor Walter Thaumaturgo (22 m), Rua Expedicionário José Antônio Moreira (27 m), Rua Pasqua Scauzoto Pastorelli (32 m), Rua Doutor Benedito Cursino dos Santos (53 m) · bairro Independência · 1º Subdistrito
- **Fotos do usuário:** nenhuma — modelo será de baixa fidelidade até receber referências.
  - OSM w1354037012 'Câmara Municipal de Taubaté' (building=civic, 1.609 m²), ao lado da Avenida do Povo.
- **Partes estimadas:** toda a arquitetura (sem referência fotográfica)
- **Pendências:** Sem foto: enviar fotos da fachada para modelagem fiel.

### Avenida do Povo — Avenida do Povo

- **ID:** `avenida-do-povo` · **Status:** ✅ confirmada · **Confiança:** alta
- **OSM:** [way 473910486 v4](https://www.openstreetmap.org/way/473910486) — nome no OSM: *Avenida do Povo*, outbuilding/roof
- **Coordenadas:** -23.0320388, -45.5675591 · altitude do terreno ≈ 581 m · local (-1195.1, -591.2) m
- **Planta:** 6624 m², 250.5 × 27.3 m, eixo maior a 125.2°
- **Endereço (vias OSM):** Avenida Professor Walter Thaumaturgo (0 m), Rua Pedro Perelli (62 m) · bairro Centro · 1º Subdistrito
- **Fotos do usuário:** nenhuma — modelo será de baixa fidelidade até receber referências.
  - OSM w473910486 'Avenida do Povo' (building=roof, 250×27 m) ao longo da Av. Prof. Walter Thaumaturgo.
- **Partes estimadas:** estrutura da cobertura (sem referência fotográfica)
- **Pendências:** Sem foto: enviar fotos para modelagem fiel da cobertura.

### Torres retransmissoras do Alto São Pedro

Todas as torres de comunicação mapeadas no OSM num raio de 650 m do topo do morro. Posições confirmadas (nós OSM); a emissora só é atribuída quando há evidência.

| Torre (OSM) | Classe | Lat, Lon | Alt. terreno | Emissora | Candidatos por proximidade (< 45 m) |
|---|---|---|---|---|---|
| [node 8907256655](https://www.openstreetmap.org/node/8907256655) | communication_tower | -23.036040, -45.545881 | 671 m | TV Vanguarda (Globo) | — |
| [node 8907264917](https://www.openstreetmap.org/node/8907264917) | mobile_phone_tower | -23.037041, -45.548952 | 639 m | não identificada | — |
| [node 7778053149](https://www.openstreetmap.org/node/7778053149) | mobile_phone_tower | -23.036314, -45.545109 | 677 m | não identificada | Rádio Metropolitana (25 m) |
| [node 8907248547](https://www.openstreetmap.org/node/8907248547) | mobile_phone_tower | -23.037562, -45.545007 | 676 m | não identificada | — |
| [node 7778053147](https://www.openstreetmap.org/node/7778053147) | mobile_phone_tower | -23.036314, -45.544969 | 678 m | não identificada | Rádio Metropolitana (16 m); Rádio Cacique Taubaté (38 m) |
| [node 8907263120](https://www.openstreetmap.org/node/8907263120) | mobile_phone_tower | -23.040921, -45.544637 | 652 m | não identificada | — |
| [node 7778053148](https://www.openstreetmap.org/node/7778053148) | mobile_phone_tower | -23.036144, -45.544430 | 676 m | não identificada | Rádio Cacique Taubaté (9 m) |
| [node 2239053752](https://www.openstreetmap.org/node/2239053752) | mobile_phone_tower | -23.036540, -45.544369 | 680 m | não identificada | Rádio Cacique Taubaté (42 m) |
| [node 7778053151](https://www.openstreetmap.org/node/7778053151) | mobile_phone_tower | -23.037037, -45.544300 | 682 m | não identificada | — |
| [node 7778053146](https://www.openstreetmap.org/node/7778053146) | mobile_phone_tower | -23.036065, -45.544189 | 675 m | não identificada | Rádio Cacique Taubaté (35 m) |
| [node 8907256654](https://www.openstreetmap.org/node/8907256654) | mobile_phone_tower | -23.035414, -45.544169 | 665 m | não identificada | — |
| [node 7778053150](https://www.openstreetmap.org/node/7778053150) | communication_tower | -23.036432, -45.543991 | 679 m | não identificada | — |

**Emissoras pendentes:**
- SBT: nenhum objeto OSM ou registro POI com o nome no Alto São Pedro. Para posicionar, enviar foto da torre/placa ou link do objeto no OSM.
- TV Band Vale: único registro encontrado é o escritório no Taubaté Shopping (Av. Charles Schnneider, 1700), não a torre. Para posicionar, enviar foto da torre/placa ou link do objeto no OSM.

## O que preciso de você para fechar as pendências

1. **Teatro Metrópole** e **Prefeitura**: confirmar o lote (link do Google Maps/OSM ou foto aérea).
2. **Terminal Rodoviário**: a foto é da Rodoviária Nova (intermunicipal) ou da Rodoviária Velha (urbana)?
3. **Havan**: a foto é da loja do Centro (Rua Visconde do Rio Branco) ou de outra unidade?
4. **Relógio da CTI**: confirmar que é o *Edifício Félix Guisard* (Praça Félix Guisard).
5. **SBT, Band e demais emissoras**: fotos das torres ou da placa de identificação.
6. **Museu Mazzaropi, Câmara Municipal, Avenida do Povo**: fotos das fachadas (hoje modelados com baixa fidelidade).
7. Liberar `overpass-api.de` e `nominatim.openstreetmap.org` no ambiente permite conferir nós de POI do OSM.
