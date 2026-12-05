"""
Especificação curada da identificação geográfica (decisões humanas/analíticas).

Cada entrada aponta para objetos REAIS do OpenStreetMap (ids "w..."/"n..."/"r..."),
obtidos do Overture Maps release 2026-11-18.0 (redistribuição do OSM no AWS Open
Data). Nada aqui contém coordenadas digitadas à mão: todas as coordenadas são
calculadas por tools/build_landmarks.py a partir das geometrias do OSM (ou, nos
casos "provisória", de um contorno de edifício real + registro de endereço).

Status:
  confirmada                  -> objeto OSM com o nome da referência + coerência com as fotos
  confirmada_por_correspondencia -> objeto OSM existe com outro nome; identificação por evidências
  provisoria                  -> sem nome no OSM; posição de contorno real + endereço de registro POI
  pendente                    -> sem evidência suficiente; NÃO posicionado no mundo
"""

FOTOS = {
    "1000000497.jpg": "Mercado Municipal — cobertura metálica azul escalonada, bancas de frutas",
    "1000000498.jpg": "Mercado Municipal — fachada art déco com letreiro 'MERCADO MUNICIPAL'",
    "1000000499.jpg": "Catedral de São Francisco das Chagas — fachada amarela, duas torres com cúpulas",
    "1000000500.jpg": "Santuário de Santa Teresinha — neogótico branco com pináculos",
    "1000000501.jpg": "Fábrica da CTI — fachada de tijolos com portão central e placa 'Taubaté'",
    "1000000502.jpg": "Teatro Metrópole — sobrado eclético vermelho e branco, nº 312, calçadão",
    "1000000503.jpg": "Convento Santa Clara — igreja branca com rosácea e três arcos",
    "1000000504.jpg": "Parque Municipal Vale do Itaim — portal amarelo e branco com arcos",
    "1000000505.jpg": "Alto do Cristo — Cristo Redentor sobre base cilíndrica envidraçada",
    "1000000506.jpg": "Estátua de Monteiro Lobato com a boneca Emília",
    "1000000507.jpg": "Havan — fachada neoclássica branca com frontão e colunas",
    "1000000508.jpg": "Taubaté Shopping — fachada laranja/tijolo com pano de vidro verde",
    "1000000509.jpg": "Prefeitura — edifício colonial azul e branco com varandas",
    "1000000510.jpg": "Terminal Rodoviário de Taubaté — cobertura em treliça espacial e testeira azul",
    "1000000511.jpg": "Museu Monteiro Lobato (Sítio do Picapau Amarelo) — casarão branco térreo e cruzeiro",
    "1000000512.jpg": "Relógio da CTI — torre amarela com relógios no topo",
    "1000000513.jpg": "Via Vale Garden Shopping — letreiro vermelho '♥TAUBATÉ'",
    "1000000330.png": "TV Vanguarda — torre de transmissão laranja/branca e muro com letreiro 'VANGUARDA'",
}

LANDMARKS = [
    dict(
        id="mercado-municipal", nome="Mercado Municipal de Taubaté", nome_lista="Mercado Municipal",
        categoria="comércio / patrimônio", status="confirmada", confianca="alta",
        osm="w472390109", camada="buildings",
        places=["Mercado Municipal de Taubaté"],
        fotos=["1000000497.jpg", "1000000498.jpg"],
        fachada=dict(para_via="Praça Doutora Paula de Toledo"),
        evidencias=[
            "OSM w472390109 'Mercado Municipal de Taubaté' (building=roof, 7.217 m²) — cobertura coerente com a foto da estrutura metálica azul.",
            "Registro POI 'Mercado Municipal de Taubaté', Praça Dr. Paula de Tolêdo, 50 — o polígono OSM faz frente para a Praça Doutora Paula de Toledo.",
        ],
        estimado=["fachadas voltadas para as ruas Coronel Jordão e Bispo Rodovalho (sem foto)",
                  "posição exata da fachada art déco ao longo da frente da praça"],
    ),
    dict(
        id="catedral-sao-francisco-das-chagas", nome="Catedral de São Francisco das Chagas",
        nome_lista="Catedral São Francisco das Chagas", categoria="religioso / patrimônio",
        status="confirmada", confianca="alta", osm="w679362332", camada="buildings",
        relacionados=["w625064859"],
        places=["Catedral São Francisco das Chagas", "Catedral Diocesana De Taubaté"],
        fotos=["1000000499.jpg"],
        fachada=dict(para_landuse="w625064859", eixo=True),
        evidencias=[
            "OSM w679362332 'Catedral de São Francisco das Chagas' (building=cathedral, 906 m²).",
            "Junto à Praça Dom Epaminondas (OSM w625064859); registro POI 'Praça Dom Epaminondas, 30'.",
        ],
        estimado=["fachada posterior e abside (foto mostra fachada e lateral esquerda)"],
    ),
    dict(
        id="santuario-santa-teresinha", nome="Santuário Diocesano de Santa Teresinha",
        nome_lista="Santuário Santa Terezinha", categoria="religioso / patrimônio",
        status="confirmada", confianca="alta", osm="w472390099", camada="buildings",
        relacionados=["w472390095"], places=["Santuário Diocesano de Santa Teresinha"],
        fotos=["1000000500.jpg"],
        fachada=dict(para_landuse="w472390095", eixo=True),
        evidencias=[
            "OSM w472390099 'Santuário Santa Teresinha' (building=church).",
            "Na Praça Santa Terezinha (OSM w472390095); registro POI 'Praça Santa Terezinha'.",
        ],
        estimado=["lado direito e fundos (a foto mostra fachada e lateral esquerda)",
                  "fachada assumida voltada para a praça (noroeste)"],
    ),
    dict(
        id="fabricas-cti", nome="Companhia Taubaté Industrial (CTI)", nome_lista="Fábricas da CTI",
        categoria="industrial / patrimônio", status="confirmada", confianca="alta",
        osm="w543912605", camada="buildings", places=[],
        fotos=["1000000501.jpg"],
        fachada=dict(para_via="Rua Benjamin Constant"),
        evidencias=[
            "OSM w543912605 'Companhia Taubaté Industrial' (building=industrial, 12.114 m²).",
            "Quadra entre Rua Benjamin Constant, Av. Tiradentes, Rua Padre Diogo Antônio Feijó e Praça Félix Guisard.",
        ],
        estimado=["qual trecho da quadra corresponde à fachada da foto (assumido: frente da Rua Benjamin Constant)",
                  "coberturas (sheds) e fachadas não fotografadas"],
    ),
    dict(
        id="teatro-metropole", nome="Teatro Metrópole", nome_lista="Teatro Metrópole",
        categoria="cultura / patrimônio", status="provisoria", confianca="média",
        footprint_mais_proximo=dict(lon=-45.55531318796372, lat=-23.02592005810045,
                                    via="Rua Duque de Caxias", area_min=300),
        places=["Teatro Metrópole Taubaté"], fotos=["1000000502.jpg"],
        fachada=dict(para_via="Rua Duque de Caxias"),
        evidencias=[
            "Registro POI 'Teatro Metrópole Taubaté', Rua Duque de Caxias, 312 — a foto mostra o número 312 na fachada e o calçadão.",
            "OSM confirma a Rua Duque de Caxias como via de pedestres (calçadão) no ponto.",
            "Não há edifício com o nome no OSM (camadas disponíveis). Contorno usado: edifício real (Google Open Buildings) com 22,9 m de frente para o calçadão.",
        ],
        pendencias=["Confirmar no OSM/Overpass (amenity=theatre) ou enviar foto aérea/mapa do lote."],
        estimado=["profundidade do edifício e fundos"],
    ),
    dict(
        id="convento-santa-clara", nome="Convento de Santa Clara", nome_lista="Convento Santa Clara",
        categoria="religioso / patrimônio", status="confirmada", confianca="alta",
        osm="w1148080882", camada="buildings", relacionados=["r15514062"],
        places=["Convento Santa Clara"], fotos=["1000000503.jpg"],
        fachada=dict(para_landuse="w479940214", eixo=True),
        evidencias=[
            "OSM r15514062 'Convento Santa Clara' (building=monastery) e w1148080882 'Igreja Santa Clara' (building=church).",
            "Registro POI 'Convento Santa Clara', Praça Anchieta.",
        ],
        estimado=["orientação da fachada (assumida para o largo a sudoeste)", "alas do convento atrás da igreja"],
    ),
    dict(
        id="parque-vale-do-itaim", nome="Parque Municipal Vale do Itaim", nome_lista="Parque do Itaim",
        categoria="parque", status="confirmada", confianca="alta",
        osm="w325368108", camada="land_use",
        portal=dict(lon=-45.53380879, lat=-23.0372587),
        places=["Parque Vale do Itaim", "Parque do Itaim"], fotos=["1000000504.jpg"],
        evidencias=[
            "OSM w325368108 'Parque Vale do Itaim' (leisure=park, ~206 ha).",
            "Registro POI 'Parque Vale do Itaim', R. José de Lima, 450 — a 4,5 m do limite do parque, onde uma via de acesso entra no parque (portal).",
        ],
        estimado=["posição exata do portal (cruzamento da via de acesso com o limite do parque)"],
    ),
    dict(
        id="alto-do-cristo", nome="Cristo Redentor — Praça do Cristo Redentor (Alto São Pedro)",
        nome_lista="Alto do Cristo", categoria="monumento / mirante", status="confirmada", confianca="alta",
        osm="n5077763433", camada="infrastructure", relacionados=["w214343836"],
        places=[], fotos=["1000000505.jpg"],
        evidencias=[
            "OSM w214343836 'Praça do Cristo Redentor de Taubaté' (leisure=park) e nó de mirante n5077763433 dentro da praça.",
            "Bairro Alto de São Pedro — o mesmo morro das torres de transmissão.",
        ],
        estimado=["altura da estátua e da base (sem cota nos dados)", "posição da estátua = nó de mirante OSM"],
    ),
    dict(
        id="estatua-monteiro-lobato", nome="Estátua de Monteiro Lobato", nome_lista="Estátua Monteiro Lobato",
        categoria="monumento", status="confirmada", confianca="alta",
        osm="n11780378334", camada="infrastructure", places=[], fotos=["1000000506.jpg"],
        fachada=dict(para_via="Avenida dos Bandeirantes"),
        evidencias=[
            "OSM n11780378334 tourism=artwork 'Monteiro Lobato', no entroncamento da Av. dos Bandeirantes, Av. Saudade e Av. Juscelino Kubitschek, junto à Via Dutra.",
            "Há outro nó artwork sem nome a 175 m (n11780378335) — não modelado por falta de referência.",
        ],
        estimado=["altura total (estimada pela foto)", "orientação (assumida para a Av. dos Bandeirantes)"],
    ),
    dict(
        id="havan", nome="Havan Taubaté", nome_lista="Havan", categoria="comércio",
        status="confirmada", confianca="média", osm="w479940216", camada="buildings",
        places=["Havan"], fotos=["1000000507.jpg"],
        fachada=dict(para_via="Rua Visconde do Rio Branco"),
        evidencias=[
            "OSM w479940216 'Havan' (building=commercial, 2.234 m²) no Centro.",
            "Registro POI 'Havan', Praça Monsenhor Silva Barros, 16 — essa praça fica a 165 m do edifício OSM (o ponto do POI está geocodificado errado, mas o endereço coincide).",
            "Há um segundo registro POI 'Havan' na Av. Dom Pedro I, 7101 (junto ao Via Vale), sem edifício no OSM.",
        ],
        pendencias=["Confirmar se a foto é da loja do Centro (OSM) ou de outra unidade."],
        estimado=["fachadas laterais e fundos", "lado da fachada principal (assumido: Rua Visconde do Rio Branco)"],
    ),
    dict(
        id="taubate-shopping", nome="Taubaté Shopping Center", nome_lista="Taubaté Shopping",
        categoria="comércio", status="confirmada", confianca="alta",
        osm="w505412781", camada="buildings", relacionados=["w124616653", "w879059097"],
        places=["Taubaté Shopping Center"], fotos=["1000000508.jpg"],
        fachada=dict(para_via="Avenida Charles Schneider"),
        evidencias=[
            "OSM w124616653 landuse=retail 'Taubaté Shopping' contendo o edifício w505412781 (31.120 m²).",
            "Registro POI 'Taubaté Shopping Center', Av. Charles Schnneider, 1700.",
        ],
        estimado=["volumetria interna, alturas e fachadas não fotografadas"],
    ),
    dict(
        id="prefeitura", nome="Prefeitura Municipal de Taubaté (Palácio Bom Conselho)",
        nome_lista="Prefeitura", categoria="governo / patrimônio", status="provisoria", confianca="baixa",
        footprint_mais_proximo=dict(lon=-45.56549009, lat=-23.03108664, via="Avenida Tiradentes", area_min=500),
        places=["Prefeitura Municipal de Taubaté"], fotos=["1000000509.jpg"],
        fachada=dict(para_via="Avenida Tiradentes"),
        evidencias=[
            "Registro POI 'Prefeitura Municipal de Taubaté', Av. Tiradentes, 520 (confiança 0,99).",
            "Não há edifício com o nome no OSM (camadas disponíveis). Contorno provisório: edifício real (Google Open Buildings, 754 m²) com frente para a Av. Tiradentes, o mais próximo do registro.",
        ],
        pendencias=["Confirmar qual edifício do quarteirão é o da foto (há outro contorno de 3.505 m² a 54 m)."],
        estimado=["planta, fundos e pátio interno"],
    ),
    dict(
        id="terminal-rodoviario", nome="Terminal Rodoviário de Taubaté (Rodoviária Nova)",
        nome_lista="Terminal Rodoviário de Taubaté", categoria="transporte", status="confirmada",
        confianca="média", osm="w479940212", camada="infrastructure", relacionados=["w480748833"],
        places=["Rodoviária Nova"], fotos=["1000000510.jpg"],
        fachada=dict(para_via="Rua Benedito ds Silveira Morais"),
        evidencias=[
            "OSM w479940212 'Terminal Rodoviário Intermunicipal - Rodoviária Nova' (amenity=bus_station, 147×71 m).",
            "Alternativa: OSM w480748833 'Terminal Rodoviário Urbano de Passageiros de Taubaté João Francisco dos Santos' (Rodoviária Velha).",
            "A testeira da foto diz 'TERMINAL RODOVIÁRIO DE TAUBATÉ' (sem 'Urbano'), por isso a escolha da Rodoviária Nova.",
        ],
        pendencias=["Confirmar se a foto é da Rodoviária Nova ou da Rodoviária Velha (urbana)."],
        estimado=["posição da cobertura dentro da área do terminal", "fachada principal (assumida para a via principal)"],
    ),
    dict(
        id="museu-monteiro-lobato", nome="Museu Histórico, Folclórico e Pedagógico Monteiro Lobato (Sítio do Picapau Amarelo)",
        nome_lista="Museu Monteiro Lobato", categoria="cultura / patrimônio", status="confirmada", confianca="alta",
        osm="w480748834", camada="buildings", relacionados=["w665724964"],
        places=["Museu Monteiro Lobato", "Sítio do Pica-Pau Amarelo"], fotos=["1000000511.jpg"],
        fachada=dict(para_landuse="w665724964"),
        evidencias=[
            "OSM w480748834 'Museu Monteiro Lobato' dentro da área w665724964 'Museu Histórico Folclórico e Pedagógico Monteiro Lobato'.",
            "Registro POI 'Museu Monteiro Lobato', Av. Monteiro Lobato, s/n.",
        ],
        estimado=["alas em torno do pátio (o contorno OSM é um retângulo de 50×41 m)", "orientação da fachada (assumida para o jardim do museu, onde fica o cruzeiro)"],
    ),
    dict(
        id="relogio-cti", nome="Torre do Relógio da CTI (Edifício Félix Guisard)", nome_lista="Relógio da CTI",
        categoria="patrimônio / marco urbano", status="confirmada_por_correspondencia", confianca="média",
        osm="w245064623", camada="buildings", relacionados=["w894387461"],
        places=["CTI Torre do Relógio"], fotos=["1000000512.jpg"],
        fachada=dict(para_via="Praça Félix Guisard"),
        evidencias=[
            "OSM w245064623 'Edifício Félix Guisard' (building=civic, 10 pavimentos, planta estreita 13×6 m) — torre compatível com a foto.",
            "Registro POI 'CTI Torre do Relógio', Praça Félix Guisard, a 29 m do edifício.",
        ],
        pendencias=["O nome no OSM é 'Edifício Félix Guisard'; confirmar que é a torre do relógio."],
        estimado=["mostradores do relógio nas 4 faces (a foto mostra 2)", "altura (10 pavimentos ≈ 36 m + coroamento)"],
    ),
    dict(
        id="via-vale-garden-shopping", nome="Via Vale Garden Shopping", nome_lista="Via Vale Shopping",
        categoria="comércio", status="confirmada", confianca="alta", osm="w543551975", camada="buildings",
        places=["Via Vale Garden Shopping"], fotos=["1000000513.jpg"],
        fachada=dict(para_via="Avenida Dom Pedro I"),
        evidencias=[
            "OSM w543551975 'Via Vale Garden Shopping' (32.347 m²).",
            "Registro POI 'Via Vale Garden Shopping', Av. Dom Pedro I, 7181.",
        ],
        estimado=["posição do letreiro '♥TAUBATÉ' na entrada", "fachadas não fotografadas"],
    ),
    dict(
        id="tv-vanguarda", nome="TV Vanguarda — estação transmissora (Alto São Pedro)", nome_lista="TV Vanguarda",
        categoria="telecomunicações", status="confirmada", confianca="alta",
        osm="w471255082", camada="buildings", relacionados=["n8907256655"],
        places=[], fotos=["1000000330.png"],
        fachada=dict(para_via="Rua Maria Francisca Marcondes"),
        evidencias=[
            "OSM w471255082 'TV Vanguarda' no Alto de São Pedro, com a torre de comunicação OSM n8907256655 junto ao lote.",
            "A foto (Street View) mostra a torre com a base 'VANGUARDA' atrás de muro — compatível.",
        ],
        estimado=["altura da torre (sem tag height no OSM)"],
    ),
    dict(
        id="museu-mazzaropi", nome="Museu Mazzaropi", nome_lista="Museu Mazzaropi",
        categoria="cultura", status="confirmada", confianca="alta", osm="w363289192", camada="buildings",
        places=["Museu Mazzaropi"], fotos=[],
        fachada=dict(para_via="Estrada Municipal Amácio Mazzaropi"),
        evidencias=[
            "OSM w363289192 'Museu Mazzaropi' (62×16 m).",
            "Registro POI 'Museu Mazzaropi', Estr. Amácio Mazzaropi, 249.",
        ],
        pendencias=["Sem foto: enviar fotos da fachada para modelagem fiel."],
        estimado=["toda a arquitetura (sem referência fotográfica)"],
    ),
    dict(
        id="camara-municipal", nome="Câmara Municipal de Taubaté", nome_lista="Câmara Municipal de Taubaté",
        categoria="governo", status="confirmada", confianca="alta", osm="w1354037012", camada="buildings",
        places=[], fotos=[],
        fachada=dict(para_via="Avenida Professor Walter Thaumaturgo"),
        evidencias=["OSM w1354037012 'Câmara Municipal de Taubaté' (building=civic, 1.609 m²), ao lado da Avenida do Povo."],
        pendencias=["Sem foto: enviar fotos da fachada para modelagem fiel."],
        estimado=["toda a arquitetura (sem referência fotográfica)"],
    ),
    dict(
        id="avenida-do-povo", nome="Avenida do Povo", nome_lista="Avenida do Povo",
        categoria="espaço de eventos coberto", status="confirmada", confianca="alta",
        osm="w473910486", camada="buildings", places=[], fotos=[],
        evidencias=["OSM w473910486 'Avenida do Povo' (building=roof, 250×27 m) ao longo da Av. Prof. Walter Thaumaturgo."],
        pendencias=["Sem foto: enviar fotos para modelagem fiel da cobertura."],
        estimado=["estrutura da cobertura (sem referência fotográfica)"],
    ),
]

# Torres do Alto São Pedro: todas as torres OSM do morro são modeladas na posição do OSM.
TORRES = dict(
    centro=dict(lon=-45.5452, lat=-23.0362), raio_m=650,
    atribuicoes={
        "n8907256655": dict(emissora="TV Vanguarda (Globo)", confianca="alta",
                            motivo="torre junto ao lote OSM 'TV Vanguarda'; foto do usuário"),
    },
    sites_nomeados=[  # edifícios/POIs com nome, usados apenas como candidatos por proximidade
        dict(nome="Record Litoral e Vale", osm="w991810387"),
        dict(nome="Rádio Cacique Taubaté", osm="w991810386"),
        dict(nome="Rádio Metropolitana", place="Rádio Metropolitana"),
    ],
    pendentes=[
        dict(emissora="SBT", motivo="nenhum objeto OSM ou registro POI com o nome no Alto São Pedro"),
        dict(emissora="TV Band Vale", motivo="único registro encontrado é o escritório no Taubaté Shopping (Av. Charles Schnneider, 1700), não a torre"),
    ],
)
