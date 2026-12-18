"""Roteiro da Caminhada Center Vale: partida, paradas e chegada.

Cada ponto tem a coordenada de onde a rota passa e a evidência usada para localizá-lo
(OpenStreetMap / Overture Places e Divisions, release 2026-11-18.0). A rota a pé é traçada
pelas vias do OSM entre estes pontos, na ordem, sem usar rodovias de pista dupla (Via Dutra).
"""

# (lat, lon) do ponto de referência; a rota passa pelo nó de via mais próximo
PONTOS = [
    dict(id="largada", tipo="largada", nome="Largada — Jardim Gurilândia", curto="Jardim Gurilândia",
         cidade="Taubaté", lat=-23.00505, lon=-45.5298,
         evidencia="Overture Divisions: macrohood 'Jardim Gurilândia' (-23.00505, -45.5298); ruas com nomes do "
                   "Sítio do Picapau Amarelo (Narizinho, Pedrinho, Dona Benta) e da Cinderela.",
         descricao="Bairro da zona norte de Taubaté, com ruas batizadas com personagens de Monteiro Lobato e dos contos "
                   "de fadas. Aqui acontecem a concentração, a cerimônia de abertura e a largada."),
    dict(id="taubate-shopping", tipo="parada", nome="Taubaté Shopping", curto="Taubaté Shopping",
         cidade="Taubaté", lat=-23.023944, lon=-45.581927,
         evidencia="Overture Places: 'Taubaté Shopping Center', Av. Charles Schnneider, 1700 (confiança 1,0); "
                   "contorno OSM way 505412781 (mesmo modelo 3D do app Taubaté 3D).",
         descricao="Primeira parada, na Avenida Charles Schneider. Ponto de hidratação reforçado e carimbo do passaporte."),
    dict(id="quiririm", tipo="parada", nome="Quiririm", curto="Quiririm",
         cidade="Taubaté", lat=-23.0293, lon=-45.6255,
         evidencia="Overture Divisions: macrohood 'Quiririm' (-23.02715, -45.62589); Places: 'Estação Quiririm', "
                   "'Palco de Eventos de Quiririm', 'PAMO UBS Quiririm'.",
         descricao="Distrito de Taubaté marcado pela imigração italiana. A rota passa pelo centro do distrito, perto da "
                   "antiga estação de trem."),
    dict(id="cacapava", tipo="parada", nome="Centro de Caçapava", curto="Caçapava",
         cidade="Caçapava", lat=-23.10161, lon=-45.70832,
         evidencia="Overture Places: 'Igreja Matriz de São João Batista', Praça Doutor Pedro de Toledo (confiança 0,99); "
                   "'Prefeitura de Caçapava' a 500 m.",
         descricao="Parada na praça da Igreja Matriz de São João Batista, no centro de Caçapava, depois de 14 km pela "
                   "Rodovia Vito Ardito."),
    dict(id="nestle", tipo="parada", nome="Fábrica da Nestlé", curto="Nestlé",
         cidade="Caçapava", lat=-23.11476, lon=-45.71811,
         evidencia="OSM (Overture land_use, classe industrial): 'Nestle do Brasil' (-23.11476, -45.71811); "
                   "Places: 'Nestlé- Caçapava'. A rota passa pela Avenida Henry Nestlé.",
         descricao="Vista da fábrica da Nestlé em Caçapava, na Avenida Henry Nestlé."),
    dict(id="distrito-industrial", tipo="parada", nome="Distrito Industrial de São José dos Campos",
         curto="Distrito Industrial", cidade="São José dos Campos", lat=-23.16393, lon=-45.82319, snap_rota=True,
         evidencia="Não há lugar com o nome exato 'Distrito Industrial' no caminho. Foi usado o polo industrial ao longo "
                   "da Avenida General Motors (OSM land_use industrial 'General Motors', 2,1 km²; também Ericsson, "
                   "Parker e o Parque Tecnológico em Eugênio de Melo). O ponto é o trecho da rota mais próximo.",
         descricao="Trecho da Avenida General Motors, no polo industrial da zona leste de São José dos Campos, depois "
                   "de Eugênio de Melo."),
    dict(id="havan-sjc", tipo="parada", nome="Havan São José dos Campos", curto="Havan SJC",
         cidade="São José dos Campos", lat=-23.181258, lon=-45.868194,
         evidencia="Overture Places: 'Havan São José dos Campos', Av. Pres. Juscelino Kubitschek, 1600 (confiança 0,99).",
         descricao="Última parada antes da chegada, na Avenida Presidente Juscelino Kubitschek."),
    dict(id="center-vale", tipo="chegada", nome="Chegada — Center Vale Shopping", curto="Center Vale",
         cidade="São José dos Campos", lat=-23.2005, lon=-45.8803,
         evidencia="Overture Places: dezenas de lojas em 'Avenida Deputado Benedito Matarazzo, 9403' com o nome "
                   "CenterVale (ex.: 'Cinemark CenterVale Shopping', confiança 0,98); macrohood 'Jardim Oswaldo Cruz'.",
         descricao="Chegada na Avenida Deputado Benedito Matarazzo. Aqui acontecem a cerimônia de encerramento e o "
                   "embarque nos ônibus de volta para Taubaté."),
]

# pontos só de passagem (rótulos no caminho)
PASSAGENS = [
    dict(id="eugenio-de-melo", nome="Eugênio de Melo", lat=-23.13927, lon=-45.78581,
         evidencia="Overture Divisions: locality/neighborhood 'Eugênio de Melo'."),
    dict(id="vila-industrial", nome="Vila Industrial", lat=-23.1764, lon=-45.85791,
         evidencia="Overture Divisions: macrohood 'Vila Industrial'."),
]

# Retângulo (lon/lat) usado para listar os bairros de Taubaté no formulário de inscrição
TAUBATE_BAIRROS_BBOX = (-45.66, -23.13, -45.43, -22.93)
