# Caminhada Center Vale — jogo 3D

`web/caminhada.html` é um jogo de simulação em 3D de uma caminhada de 50 km.
- A largada é no **Jardim Gurilândia**, em Taubaté. A chegada é no **Center Vale Shopping**, em São José dos Campos.
- O jogo usa o mesmo plano local, o mesmo formato de dados e o mesmo motor de cidade do app Taubaté 3D.
- O mundo da rota é real: vias, edifícios, árvores, postes, uso do solo e relevo vêm do OpenStreetMap (via Overture) e do Copernicus GLO-30.

> **Aviso.** O jogo é uma simulação, sem vínculo com o Center Vale Shopping, a Nestlé, a Havan, o Taubaté Shopping ou as prefeituras citadas. Os locais aparecem só como pontos de passagem.
> - Não há logotipos dessas marcas.
> - O "site de inscrição" é uma tela dentro do jogo, marcada como **simulada**, e não envia dados a lugar nenhum.
> - Tudo fica salvo apenas no navegador (`localStorage`).

## Percurso

O percurso total é de 50,55 km pelas vias do OSM, sem usar a Via Dutra a pé. O perfil de altitude vem do relevo. As paradas, em ordem, são:

| Parada | km | Onde a rota passa |
|---|---|---|
| Largada · Jardim Gurilândia | 0 | arena de concentração (44 × 32 m) com palco, telão e pórtico |
| Taubaté Shopping | 7,4 | Av. Charles Schneider (o modelo 3D é o mesmo do app) |
| Quiririm | 12,0 | centro do distrito, perto da antiga estação |
| Centro de Caçapava | 26,3 | Praça Dr. Pedro de Toledo, Igreja Matriz |
| Fábrica da Nestlé | 29,0 | Av. Henry Nestlé, em Caçapava, com vista da fábrica |
| Distrito Industrial de São José dos Campos | 42,5 | Av. General Motors, no polo industrial da zona leste |
| Havan São José dos Campos | 48,0 | Av. Presidente Juscelino Kubitschek |
| Chegada · Center Vale Shopping | 50,6 | Av. Dep. Benedito Matarazzo, arena da chegada ao lado do shopping |

A localização de cada ponto e a evidência usada estão em `tools/caminhada_spec.py`. O traçado completo está em `data/caminhada_rota.geojson`.

O ônibus de volta faz 46 km do Center Vale até a largada, em Taubaté, e pode usar a Via Dutra.

## Como jogar

Abra `caminhada.html` pelo servidor de desenvolvimento ou pelo build. O app principal também tem um botão "Jogo: Caminhada Center Vale".

Na primeira tela, escolha como entrar:
- **Painel do Dono:** você administra o evento.
- **Caminhante:** você se inscreve, treina e caminha.
- **Só assistir:** você acompanha o evento.

### O tempo do jogo

- O relógio do jogo usa o horário de Brasília (UTC−3).
- Na barra de cima ficam os botões de velocidade:
  - pausa;
  - tempo real;
  - 1 min/s;
  - 10 min/s;
  - 1 h/s;
  - 1 dia/s.
- O menu **Pular** leva direto aos marcos do evento:
  - abertura e encerramento das inscrições;
  - concentração e largada;
  - tempo limite;
  - cerimônia de encerramento;
  - ônibus de volta.
- Nas cerimônias o tempo desacelera sozinho e a câmera passa a mostrar a cerimônia.

### Painel do Dono

| Aba | O que dá para fazer |
|---|---|
| Visão geral | fase do evento, números principais, calendário com "Pular para cá", cobertura dos pontos de apoio, edições (criar nova, apagar tudo) e resultados das edições |
| Calendário | abertura e encerramento das inscrições, dia e horário da largada, horário da cerimônia de encerramento, tempo limite (10–15 h), limite de vagas |
| Inscrições | inscrições por dia, por bairro e por idade (gráficos com opção de tabela), busca, filtros, lista paginada, cancelar/reativar, exportar CSV |
| Logística | doadores de água (200), de alimento saudável (185) e tendas de medicação (140); ônibus de apoio na rota; frota, capacidade e horários dos ônibus de volta, com a frota recomendada |
| Cerimônias | programação das duas cerimônias: abertura, antes da largada, e encerramento, depois da chegada ao Center Vale; com "Pular e assistir" |
| Ao vivo | caminhantes por trecho, seguir o pelotão da frente ou o ônibus vassoura, ônibus em operação e ranking dos tempos mais rápidos |
| Regras | regulamento do evento |

**As inscrições são só para moradores de Taubaté.**
- O formulário confere a cidade e o CEP (12000-000 a 12119-999).
- O bairro precisa estar na lista de 122 bairros de Taubaté do OSM.
- As inscrições simuladas do público seguem uma curva diária, com mais procura na abertura e na véspera do fechamento. Cada inscrito tem um bairro real de Taubaté.

### Caminhante

1. **Inscrição:** pelo site simulado, dentro do jogo.
2. **Treinos** de 5, 10 ou 20 km:
   - cada treino sobe o preparo, cansa e avança o relógio;
   - entre um treino e outro é preciso descansar.
3. **Mochila:**
   - itens: água, isotônico, frutas, barras, curativos, medicação de uso contínuo, protetor, boné, capa;
   - o peso da mochila deixa você mais lento.
4. **Dia da caminhada:**
   - concentração e cerimônia de abertura na arena;
   - largada às 06:00 (configurável);
   - caminhada em 3ª pessoa com hidratação, energia e saúde.

As **tendas** de água, alimento e medicação (cruz verde) ficam na beira da rota. As **paradas** carimbam o passaporte e servem de descanso.

| Tecla | Ação |
|---|---|
| Espaço / W / S | andar / parar |
| A / D | desviar para os lados |
| Shift | acelerar |
| C | ritmo (leve, moderado, forte) |
| V | câmera (atrás, longe, lado, primeira pessoa, aérea); arrastar o mouse gira |
| 1–6 | água, isotônico, fruta, barra, curativo, medicação |
| E | parar na próxima tenda |
| R | descansar numa parada |
| T | assistente automático (bebe, come e para nas tendas sozinho) |
| G | desistir (ônibus de apoio) |

Os ônibus entram em três situações:
- Se a saúde zerar, ou se o caminhante desistir, o **ônibus de apoio** o leva até a chegada.
- O **ônibus vassoura** sai 20 min depois da largada e chega ao Center Vale no tempo limite. Quem fica atrás dele segue de ônibus.

Na chegada o caminhante recebe:
- o tempo e a posição no ranking;
- o certificado em PNG, com os carimbos;
- a cerimônia de encerramento (pódio, homenagens e fogos);
- o embarque no **ônibus de volta para Taubaté**.

## Simulação

A simulação de `simulacao.js` é determinística: a mesma edição e as mesmas configurações dão sempre o mesmo resultado. Ela é recalculada quando a logística muda durante o evento.

Para cada inscrito ela sorteia:
- comparecimento;
- velocidade;
- preparo;
- tempo de descanso nas paradas;
- risco de passar mal (maior com calor, cansaço e pouca cobertura de tendas);
- se volta por conta própria ou de ônibus.

Os ônibus funcionam assim:
- **Ônibus de apoio** ficam em bases ao longo da rota, recolhem quem para e levam até a chegada.
- **Ônibus de volta** partem a cada N minutos entre a primeira e a última partida. Durante a cerimônia de encerramento eles esperam o momento do embarque. Cada ônibus só sai de novo depois de ir a Taubaté e voltar.
- A **frota recomendada** cobre o pico de embarque do fim da cerimônia.

## Arquivos

```
web/caminhada.html                 página do jogo
web/src/caminhada/
  main.js          liga tudo: dados, cena, estado, simulação, interface, ciclo principal
  dados.js         rota (projeção, faixa, lados), polilinha do ônibus, terreno
  mundo.js         streaming dos tiles da rota (edifícios, árvores, postes, chão pintado) + worker.js
  faixa.js         linha azul do percurso (malha fina sobre o chão, nítida perto da câmera)
  cena.js          renderização, céu e sol pela hora, câmeras (órbita, seguir, cinema, caminhante)
  estruturas.js    arenas, palcos, telões, pórticos, tendas, ônibus, rótulos das paradas
  pessoas.js       multidão instanciada com poses (andar, torcer, beber, aplaudir, sentar…)
  visual.js        posiciona público, caminhantes, voluntários e ônibus a cada quadro
  cerimonias.js    programação, telões, legendas, tomadas de câmera, fogos e confete, sons
  relogio.js       relógio do jogo (UTC−3) e velocidades
  estado.js        calendário, fases, inscrições, configuração, histórico (localStorage)
  armazem.js       localStorage protegido (sem ele o jogo funciona, só não guarda nada)
  inscricoes.js    validação do formulário e geração das inscrições simuladas
  simulacao.js     o dia da caminhada (caminhantes, apoio, vassoura, ônibus de volta, resultados)
  jogador.js       modo Caminhante e certificado
  ui/              barra de cima, rota, acontecimentos, Painel do Dono, telas e gráficos
web/src/core/binario.js            baixa binários direto (.bin) ou em base64 dentro de JSON (versão artefato)
web/public/caminhada/
  rota.json        rotas, paradas, arenas, perfil, bairros de Taubaté, índice dos tiles
  tiles/           26 pacotes de tiles de 500 m (mesmo formato do app)
  relevo_corredor.bin, relevo_regional.bin, cobertura_regional.bin   relevo (10 m e 250 m) e cor do chão distante
tools/caminhada_spec.py    pontos do roteiro, com evidências
tools/build_caminhada.py   pipeline de dados do jogo
tools/montar_artefato.py   pasta para publicar como artefato do Claude (web/dist-artefato/)
```

Endereço do jogo: `caminhada.html?q=baixa|media|alta` força a qualidade e `?intro=0` pula a tela inicial.

## Versão artefato (claude.ai)

```bash
cd web && npm run build && cd ..
python tools/montar_artefato.py    # web/dist-artefato/: index.html + só os arquivos que o jogo usa
```

A hospedagem de artefatos só serve tipos de texto e imagem, então o script converte os `.bin` em JSON com base64 e cada glTF + `.bin` em um GLB em base64 (`src/core/binario.js` decodifica). O jogo roda num iframe com sandbox lá: as confirmações usam janelas da própria página (o `confirm()` do navegador é bloqueado), “Exportar CSV” abre o texto para copiar e o certificado oferece “Copiar imagem” (downloads também são bloqueados). Fora de um iframe tudo funciona como antes.

## Regenerar os dados

Rode na raiz do repositório, com o mesmo ambiente Python do app:

```bash
python tools/build_caminhada.py rota         # rotas e corredor (data/raw/caminhada/corredor.geojson)
D=data/raw/caminhada; C="--clip $D/corredor.geojson"; B=-45.891,-23.211,-45.518,-22.994
x() { python tools/overture_extract.py --theme $1 --type $2 --bbox $4 --out $D/$3.ndjson ${5:-}; }
x transportation segment segments -45.935,-23.215,-45.515,-22.985
x places place places -45.96,-23.28,-45.48,-22.95
x divisions division divisions -45.935,-23.26,-45.5,-22.97
x base land_cover land_cover -46.0,-23.45,-45.25,-22.65
x buildings building buildings $B "$C"
x base land land $B "$C"
x base land_use land_use $B "$C"
x base water water $B "$C"
x base infrastructure infrastructure $B "$C"
python tools/build_caminhada.py mundo        # relevo, tiles, rota.json
```

O traçado depende das vias extraídas, então a etapa `rota` precisa de `segments.ndjson`. Na primeira vez, extraia `segments` (e `places`/`divisions`, se quiser conferir os pontos) antes de rodar `rota`. Depois extraia o resto, recortado pelo corredor.
