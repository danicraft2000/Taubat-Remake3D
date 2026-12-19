// Telas: abertura (escolha do papel e aviso de simulação), site de inscrição simulado (só moradores de
// Taubaté), menu do caminhante (inscrição, treinos, mochila, checklist), certificado e ajuda.
import { h, nf, pct, peito, campo, modal, baixar, emQuadro } from './base.js';
import { validarFormulario, CEP_TAUBATE } from '../inscricoes.js';
import { fmtDataHora, fmtDataLonga, fmtDur, fmtHora } from '../relogio.js';
import { tLargada, tConcentracao, tLimite } from '../estado.js';
import { ITENS, TREINOS, desenharCertificado } from '../jogador.js';

const MIN = 60e3, H = 3600e3;
const AVISO = 'Jogo de simulação sem vínculo com o Center Vale Shopping, Taubaté Shopping, Nestlé, Havan ou qualquer empresa ou local citado. Os nomes servem só como referência geográfica. Nada do que você digitar sai do seu navegador.';

export function telaAbertura(root, app, { onEscolha }) {
  const m = modal(root, { classe: 'abertura', fechavel: false });
  const salvo = app.estado.d.insc.length > 0 || app.estado.d.feed.length > 1;
  m.body.append(...[
    h('div.abertura-logo', null, h('span.sol'), h('div', null, h('h1', null, 'Caminhada Center Vale'), h('p', null, 'Jardim Gurilândia (Taubaté) → Center Vale Shopping (São José dos Campos) · 50 km pela rota real'))),
    h('p', null, 'Uma caminhada longa com 6 paradas — Taubaté Shopping, Quiririm, Centro de Caçapava, Fábrica da Nestlé, Distrito Industrial de São José dos Campos e Havan São José dos Campos — ',
      'com doadores de água, alimento saudável e tendas de medicação, cerimônias de abertura e de encerramento e ônibus de apoio e de volta para Taubaté.'),
    h('div.escolhas', null,
      h('button.escolha', { onclick: () => { m.fechar(); onEscolha('dono'); } }, h('strong', null, 'Organizar o evento'), h('span', null, 'Painel do Dono: datas, inscrições, logística, cerimônias, tempo acelerado')),
      h('button.escolha', { onclick: () => { m.fechar(); onEscolha('caminhante'); } }, h('strong', null, 'Participar como caminhante'), h('span', null, 'Inscreva-se (só Taubaté), treine, monte a mochila e caminhe os 50 km')),
      h('button.escolha', { onclick: () => { m.fechar(); onEscolha('explorar'); } }, h('strong', null, 'Só explorar a rota'), h('span', null, 'Voe pela rota em 3D e veja as paradas'))),
    salvo ? h('p.nota', null, `Progresso salvo neste navegador: ${nf(app.estado.ativasN)} inscritos, relógio do jogo em ${fmtDataHora(app.estado.t)}.`) : null,
    h('p.aviso-legal', null, AVISO),
  ].filter(Boolean));
  return m;
}

// ------------------------------------------------------------------ site de inscrição (simulado)
export function siteInscricao(root, app) {
  const e = app.estado, c = e.c;
  const m = modal(root, { classe: 'site', titulo: 'Inscrição · Caminhada Center Vale' });
  const fase = e.fase();
  const ja = e.jogadorInscricao();
  m.body.append(h('div.site-faixa', null, 'SITE SIMULADO DENTRO DO JOGO · não é o site oficial de nenhuma empresa · não envia dados'));
  if (ja) {
    m.body.append(comprovante(ja, c));
    return m;
  }
  const bairros = app.dados.rj.bairros_taubate;
  const f = {
    nome: h('input', { type: 'text', autocomplete: 'off', maxlength: 60, placeholder: 'Seu nome ou apelido' }),
    idade: h('input', { type: 'number', min: 1, max: 110, placeholder: 'Anos' }),
    cidade: h('select', null, ['', 'Taubaté', 'São José dos Campos', 'Caçapava', 'Pindamonhangaba', 'Tremembé', 'Jacareí', 'Outra cidade'].map((x) => h('option', { value: x }, x || 'Selecione…'))),
    bairro: h('select', { disabled: true }, h('option', { value: '' }, 'Selecione a cidade primeiro'), ...bairros.map((b) => h('option', { value: b }, b))),
    cep: h('input', { type: 'text', inputmode: 'numeric', maxlength: 9, placeholder: '12000-000 (opcional)' }),
    camiseta: h('select', null, ['PP', 'P', 'M', 'G', 'GG', 'XG'].map((x) => h('option', { value: x, selected: x === 'M' }, x))),
    medicacao: h('input', { type: 'checkbox' }),
    autorizacao: h('input', { type: 'checkbox' }),
    regulamento: h('input', { type: 'checkbox' }),
    saude: h('input', { type: 'checkbox' }),
  };
  f.cidade.addEventListener('change', () => {
    const ok = f.cidade.value === 'Taubaté';
    f.bairro.disabled = !ok;
    f.bairro.options[0].textContent = ok ? 'Selecione seu bairro' : 'Só para moradores de Taubaté';
  });
  f.cep.addEventListener('input', () => { const d = f.cep.value.replace(/\D/g, '').slice(0, 8); f.cep.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d; });
  const caixa = (inp, txt) => h('label.check', null, inp, ' ', txt);
  const campos = {
    nome: campo('Nome', f.nome), idade: campo('Idade', f.idade, 'Mínimo 16 anos (menores de 18 com autorização)'),
    cidade: campo('Cidade onde mora', f.cidade, 'Inscrições apenas para moradores de Taubaté'), bairro: campo('Bairro', f.bairro),
    cep: campo('CEP', f.cep, `Taubaté: ${CEP_TAUBATE[0]}-000 a ${CEP_TAUBATE[1]}-999`), camiseta: campo('Camiseta', f.camiseta),
  };
  const errosCaixa = { autorizacao: h('small.erro'), regulamento: h('small.erro'), saude: h('small.erro') };
  const geral = h('p.erro-geral', { 'aria-live': 'assertive' });
  const fechadas = fase !== 'inscricoes';
  const enviar = h('button.btn.prim', { type: 'submit', disabled: fechadas }, 'Confirmar inscrição gratuita');
  const form = h('form.site-form', { novalidate: true },
    h('div.site-cab', null, h('h3', null, 'Caminhada Center Vale — 50 km'),
      h('p', null, `Largada: ${fmtDataLonga(c.dia)}, ${c.largada}, Jardim Gurilândia (Taubaté). Chegada: Center Vale Shopping (São José dos Campos).`),
      h('p', null, fechadas ? h('strong', null, fase === 'pre' ? `As inscrições abrem em ${fmtDataHora(c.inscAbre)}.` : 'As inscrições estão encerradas.')
        : `Inscrições gratuitas até ${fmtDataHora(c.inscFecha)} · ${nf(e.vagasRestantes())} vagas restantes.`)),
    h('div.linha2', null, campos.nome, campos.idade),
    h('div.linha2', null, campos.cidade, campos.bairro),
    h('div.linha2', null, campos.cep, campos.camiseta),
    caixa(f.medicacao, 'Uso medicação contínua (vou levar e tomar no horário)'),
    caixa(f.autorizacao, 'Sou menor de 18 anos e tenho autorização do responsável'), errosCaixa.autorizacao,
    caixa(f.regulamento, 'Li e aceito o regulamento (água, medicação, alimento saudável, respeito às paradas e aos ônibus de apoio)'), errosCaixa.regulamento,
    caixa(f.saude, 'Treinei caminhadas e estou em condições de saúde para caminhar 50 km'), errosCaixa.saude,
    geral, h('div.acoes', null, enviar));
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const dados = { nome: f.nome.value, idade: f.idade.value, cidade: f.cidade.value, bairro: f.bairro.value, cep: f.cep.value, camiseta: f.camiseta.value,
      medicacao: f.medicacao.checked, autorizacao: f.autorizacao.checked, regulamento: f.regulamento.checked, saude: f.saude.checked };
    const erros = validarFormulario(dados, { bairros, fase: e.fase(), vagasRestantes: e.vagasRestantes(), jaInscrito: !!e.jogadorInscricao() });
    for (const [k, cp] of Object.entries(campos)) cp.querySelector('.erro').textContent = erros[k] || '';
    for (const [k, el] of Object.entries(errosCaixa)) el.textContent = erros[k] || '';
    geral.textContent = erros.geral || (Object.keys(erros).length ? 'Corrija os campos destacados.' : '');
    if (Object.keys(erros).length) { (form.querySelector('.erro:not(:empty)')?.previousElementSibling ?? form).focus?.(); return; }
    const r = e.inscreverJogador(dados);
    app.som?.plim(1320);
    m.body.innerHTML = '';
    m.body.append(h('div.site-faixa', null, 'SITE SIMULADO DENTRO DO JOGO · não envia dados'), comprovante(r, c));
    app.aposInscricao?.();
  });
  m.body.append(form);
  setTimeout(() => f.nome.focus(), 50);
  return m;
}

function comprovante(r, c) {
  return h('div.comprovante', null,
    h('h3', null, 'Inscrição confirmada!'),
    h('div.peito', null, h('small', null, 'Número de peito'), h('strong', null, peito(r.peito))),
    h('p', null, `${r.nome} · ${r.idade} anos · ${r.bairro}, Taubaté · camiseta ${r.camiseta}`),
    h('p', null, `Retire o kit na concentração: ${fmtDataLonga(c.dia)}, a partir de ${fmtHora(tConcentracao(c))}, no Jardim Gurilândia. Largada às ${c.largada}.`),
    h('ul', null, h('li', null, 'Treine caminhadas nas próximas semanas.'), h('li', null, 'Leve água, alimento saudável e, se usar, sua medicação.'),
      h('li', null, 'Ônibus de apoio na rota e ônibus de volta para Taubaté no fim.')));
}

// ------------------------------------------------------------------ menu do caminhante
export function menuCaminhante(root, app) {
  const e = app.estado, j = app.jogador;
  let desenhar = null;
  const m = modal(root, { classe: 'caminhante', titulo: 'Caminhante', onFechar: () => { if (app._menuCaminhante === desenhar) app._menuCaminhante = null; } });
  desenhar = () => {
    m.body.innerHTML = '';
    j.recuperar(e.t);
    const insc = e.jogadorInscricao();
    const jog = e.jog;
    const fase = e.fase();
    const L0 = tLargada(e.c);
    // inscrição
    const blocoInsc = h('section.bloco', null, h('h3', null, '1. Inscrição'),
      insc ? h('p', null, `Inscrito com o número de peito ${peito(insc.peito)} (${insc.bairro}, Taubaté).`)
        : h('p', null, fase === 'pre' ? `As inscrições abrem em ${fmtDataHora(e.c.inscAbre)}.` : fase === 'inscricoes' ? `Inscrições abertas até ${fmtDataHora(e.c.inscFecha)}.` : 'As inscrições estão encerradas: você pode assistir.'),
      h('div.acoes', null,
        h('button.btn' + (insc ? '' : '.prim'), { onclick: () => { siteInscricao(root, app); } }, insc ? 'Ver comprovante' : 'Abrir o site de inscrição (simulado)'),
        !insc && fase === 'pre' ? h('button.btn', { onclick: () => { app.pular(e.c.inscAbre + MIN); desenhar(); } }, 'Pular para a abertura') : null));
    // treinos
    const fadTxt = jog.fadiga > 0.66 ? 'muito cansado' : jog.fadiga > 0.33 ? 'cansado' : 'descansado';
    const erroTreino = j.podeTreinar();
    const blocoTreino = h('section.bloco', null, h('h3', null, '2. Treinos'),
      h('div.barras', null, barra('Preparo', jog.preparo, 'bom'), barra(`Cansaço (${fadTxt})`, jog.fadiga, jog.fadiga > 0.66 ? 'critico' : 'aviso')),
      h('p.nota', null, `${jog.treinos.length} treinos feitos${jog.bolhas ? ` · ${jog.bolhas} bolha(s) cicatrizando` : ''}. Treinar aumenta o preparo; o cansaço passa com os dias de descanso. Cada treino avança o relógio do jogo.`),
      h('div.acoes', null, Object.keys(TREINOS).map((km) => h('button.btn', { disabled: !!erroTreino, onclick: () => {
        const r = j.treinar(Number(km));
        if (r.erro) app.avisar(r.erro, 'aviso');
        else app.avisar(`Treino de ${km} km em ${fmtDur(r.dur)}: preparo ${pct(r.preparo)}.${r.bolha ? ' Ganhou uma bolha: descanse!' : ''}`, r.bolha ? 'aviso' : 'bom');
        desenhar();
      } }, `Treinar ${km} km`)),
      h('button.btn', { disabled: e.t >= tConcentracao(e.c) - 2 * H, onclick: () => { app.pular(e.t + 24 * H); desenhar(); } }, 'Descansar 1 dia')),
      erroTreino ? h('p.nota', null, erroTreino) : null);
    // mochila
    const blocoMochila = h('section.bloco', null, h('h3', null, '3. Mochila'),
      h('div.mochila', null, Object.entries(ITENS).map(([k, it]) => h('div.item', null, h('span', null, it.nome, it.tecla ? h('kbd', null, it.tecla) : null),
        h('div.qtd', null, h('button.btn-mini', { onclick: () => { j.setItem(k, jog.mochila[k] - 1); desenhar(); }, 'aria-label': `Tirar ${it.nome}`, disabled: !!jog.caminhada && jog.caminhada.estado !== 'concentracao' }, '−'),
          h('output', null, jog.mochila[k]), h('button.btn-mini', { onclick: () => { j.setItem(k, jog.mochila[k] + 1); desenhar(); }, 'aria-label': `Pôr ${it.nome}`, disabled: !!jog.caminhada && jog.caminhada.estado !== 'concentracao' }, '+'))))),
      h('p.nota', null, `Peso com roupa e tênis: ${nf(j.peso(), 1)} kg. Mochila pesada deixa você mais lento e cansa mais. As tendas reabastecem água e frutas.`));
    // checklist e dia da caminhada
    const lista = j.checklist();
    const blocoDia = h('section.bloco', null, h('h3', null, '4. Dia da caminhada'),
      h('ul.checks', null, lista.map((x) => h('li', null, h(`span.status.${x.ok ? 'bom' : 'aviso'}`, null, h('span.ico', { 'aria-hidden': 'true' }, x.ok ? '✓' : '!'), h('span.sr', null, x.ok ? 'Ok: ' : 'Atenção: '), x.txt)))),
      h('p', null, e.t < L0 ? `Largada ${fmtDataLonga(e.c.dia)}, às ${e.c.largada} (faltam ${fmtDur(L0 - e.t)}).` : `A largada foi às ${e.c.largada}.`),
      h('div.acoes', null,
        jog.caminhada ? h('button.btn.prim', { onclick: () => { m.fechar(); app.modoCaminhante(); } }, 'Caminhar (câmera do caminhante)')
          : insc && e.t < tConcentracao(e.c) ? h('button.btn.prim', { onclick: () => { app.pular(tConcentracao(e.c)); m.fechar(); setTimeout(() => app.modoCaminhante(), 300); } }, 'Ir para a concentração (pular o tempo)') : null));
    m.body.append(blocoInsc, blocoTreino, blocoMochila, blocoDia);
  };
  app._menuCaminhante = desenhar;
  desenhar();
  return m;
}

function barra(rot, v, tipo) {
  return h('div.barra', null, h('span', null, rot), h('div.trilho', null, h(`i.${tipo}`, { style: { width: `${Math.round(v * 100)}%` } })), h('strong', null, pct(v)));
}

// ------------------------------------------------------------------ certificado
export function telaCertificado(root, app) {
  const cert = app.estado.jog.certificado;
  if (!cert) return null;
  // posição atualizada com quem chegou depois; depois do tempo limite ela é final
  const sim = app.getSim();
  if (sim?.pronta) {
    const res = sim.resultados(app.resultadoJogador());
    const eu = res.find((r) => r.jogador);
    if (eu) { cert.pos = eu.pos; cert.total = res.length; cert.final = app.estado.t >= tLimite(app.estado.c); }
  }
  const m = modal(root, { classe: 'certificado', titulo: 'Certificado de conclusão' });
  const cv = desenharCertificado(cert, app.dados.rota.paradas.filter((p) => p.tipo === 'parada'));
  // como imagem PNG: o botão direito (ou o toque longo no celular) salva ou copia em qualquer navegador
  const img = h('img.cert-canvas', { src: cv.toDataURL('image/png'), alt: `Certificado de conclusão da Caminhada Center Vale, nº de peito ${peito(cert.peito)}` });
  const png = () => new Promise((r) => cv.toBlob(r, 'image/png'));
  const copiar = async () => { // no quadro (artefato) o download é bloqueado: copia a imagem
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]);
      app.avisar('Certificado copiado como imagem.', 'bom');
    } catch {
      app.avisar('O navegador não deixou copiar: clique com o botão direito no certificado (ou toque e segure) e salve a imagem.', 'aviso');
    }
  };
  m.body.append(img, h('div.acoes', null,
    emQuadro ? h('button.btn.prim', { onclick: copiar }, 'Copiar imagem')
      : h('button.btn.prim', { onclick: async () => baixar(`certificado-caminhada-center-vale-${peito(cert.peito)}.png`, await png()) }, 'Baixar PNG'),
    app.jogador.cw?.estado === 'chegou' ? h('button.btn', { onclick: () => { app.jogador.embarcar(); m.fechar(); } }, 'Ir para o ônibus de volta') : null));
  if (emQuadro) m.body.append(h('p.nota', null, 'Para salvar o arquivo: botão direito no certificado → “Salvar imagem como…” (no celular, toque e segure).'));
  return m;
}

// ------------------------------------------------------------------ ajuda
export function telaAjuda(root, atribuicao = '') {
  const m = modal(root, { classe: 'ajuda', titulo: 'Como jogar' });
  const k = (t) => h('kbd', null, t);
  m.body.append(
    h('h3', null, 'Tempo do jogo'),
    h('p', null, 'Na barra de cima: pausar, tempo real, 1 min/s, 10 min/s, 1 h/s e 1 dia/s. "Pular" leva direto aos marcos do evento. Nas cerimônias o tempo desacelera sozinho para você assistir.'),
    h('h3', null, 'Câmera livre'),
    h('p', null, 'Arraste para girar, botão direito para mover, roda do mouse para aproximar. Clique na barra da rota (embaixo) para voar até um km.'),
    h('h3', null, 'Caminhante'),
    h('ul', null,
      h('li', null, k('Espaço'), ' andar/parar · ', k('W'), ' andar · ', k('S'), ' parar · ', k('A'), k('D'), ' desviar para os lados · ', k('Shift'), ' acelerar'),
      h('li', null, k('C'), ' ritmo (leve, moderado, forte) · ', k('V'), ' câmera · arraste o mouse para olhar em volta'),
      h('li', null, k('1'), ' água · ', k('2'), ' isotônico · ', k('3'), ' fruta · ', k('4'), ' barra · ', k('5'), ' curativo · ', k('6'), ' medicação'),
      h('li', null, k('E'), ' parar na próxima tenda (água, alimento ou medicação) · ', k('R'), ' descansar numa parada · ', k('T'), ' assistente automático · ', k('G'), ' desistir (ônibus de apoio)')),
    h('p', null, 'Hidratação cai com o tempo e o calor; energia cai com a distância e o ritmo; saúde cai se faltar água ou comida, com bolhas, sol forte sem boné e protetor, ou sem a medicação de uso contínuo no horário. Saúde zerada: o ônibus de apoio leva você até a chegada.'),
    h('h3', null, 'Dados do mapa'),
    h('p', null, `Ruas, prédios, uso do solo e relevo: ${atribuicao || '© colaboradores do OpenStreetMap'}.`),
    h('p.aviso-legal', null, AVISO),
  );
  return m;
}

export { AVISO };
