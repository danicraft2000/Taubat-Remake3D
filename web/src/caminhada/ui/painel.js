// Painel do Dono: visão geral, calendário (inscrições, dia e horário da caminhada), inscrições (lista,
// busca, filtros, gráficos, cancelamento, CSV), logística (água, alimento, medicação, ônibus de apoio e
// de volta para Taubaté), programação das duas cerimônias, acompanhamento ao vivo com ranking dos tempos
// mais rápidos e as regras do evento.
import { h, nf, pct, peito, campo, baixar, confirmar, telaCopiar, emQuadro, ICONE, ROTULO } from './base.js';
import { grafico, medidor } from './graficos.js';
import { fmtDataHora, fmtDataCurta, fmtHora, fmtDur, fmtTempo, paraInputData, paraInputHora, deInput, inicioDoDia, partes } from '../relogio.js';
import { FASES, tLargada, tConcentracao, tEncerramento, tLimite, tVolta, PROGRAMA_ABERTURA, PROGRAMA_ENCERRAMENTO } from '../estado.js';
import { Simulacao, EST } from '../simulacao.js';

const MIN = 60e3, H = 3600e3, D = 24 * H;
const ABAS = [
  ['geral', 'Visão geral'], ['calendario', 'Calendário'], ['inscricoes', 'Inscrições'], ['logistica', 'Logística'],
  ['cerimonias', 'Cerimônias'], ['aovivo', 'Ao vivo'], ['regras', 'Regras'],
];
const status = (tipo, txt) => h(`span.status.${tipo}`, null, h('span.ico', { 'aria-hidden': 'true' }, ICONE[tipo]), h('span.sr', null, `${ROTULO[tipo]}: `), txt);

// caminhantes por trecho de 5 km; o pedaço final depois do km 50 entra no último trecho
function porTrecho(tr, L) {
  const n = Math.max(1, Math.ceil(L / 5000 - 0.2));
  const out = [];
  for (let i = 0; i < tr.length; i++) {
    if (i < n) out.push({ rot: `${i * 5}–${i === n - 1 ? nf(L / 1000, 1) : (i + 1) * 5}`, val: tr[i] });
    else out[n - 1].val += tr[i];
  }
  return out;
}

export class Painel {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.aba = 'geral';
    this.pag = 0;
    this.filtro = { q: '', bairro: '', status: 'ativa' };
    this.el = h('aside.painel', { 'aria-label': 'Painel do Dono', hidden: true });
    this.corpo = h('div.painel-corpo');
    this.tabs = h('nav.abas', { role: 'tablist' }, ABAS.map(([id, nome]) => h('button', { role: 'tab', 'data-aba': id, onclick: () => this.mostrar(id) }, nome)));
    this.el.append(
      h('header.painel-topo', null, h('div', null, h('h2', null, 'Painel do Dono'), h('small', null, 'Você administra a Caminhada Center Vale')),
        h('button.fechar', { onclick: () => this.fechar(), 'aria-label': 'Fechar painel', title: 'Fechar' }, '×')),
      this.tabs, this.corpo);
    root.append(this.el);
    // não redesenha enquanto o botão do mouse está apertado dentro do painel (o clique se perderia)
    this.el.addEventListener('pointerdown', () => { this.apertado = true; });
    window.addEventListener('pointerup', () => { setTimeout(() => { this.apertado = false; }, 50); });
    app.estado.on((ev) => {
      if (this.el.hidden) return;
      if (ev === 'insc' && (this.aba === 'inscricoes' || this.aba === 'geral')) this.agendar();
      if (ev === 'config' && ['geral', 'aovivo'].includes(this.aba)) this.agendar();
      if (ev === 'reset') this.render();
    });
    this.tLive = 0;
  }

  get e() { return this.app.estado; }
  get c() { return this.app.estado.c; }

  abrir(aba) { this.el.hidden = false; this.mostrar(aba || this.aba); this.app.onPainel?.(true); }
  fechar() { this.el.hidden = true; this.app.onPainel?.(false); }
  alternar() { if (this.el.hidden) this.abrir(); else this.fechar(); }
  aberto() { return !this.el.hidden; }

  mostrar(id) {
    this.aba = id;
    for (const b of this.tabs.children) { const on = b.dataset.aba === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    this.render();
  }

  agendar() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.render(); }, 900);
  }

  render() {
    const y = this.corpo.scrollTop;
    this.corpo.innerHTML = '';
    const fn = { geral: this.geral, calendario: this.calendario, inscricoes: this.inscricoes, logistica: this.logistica, cerimonias: this.cerimonias, aovivo: this.aoVivo, regras: this.regras }[this.aba];
    fn.call(this, this.corpo);
    this.corpo.scrollTop = y;
  }

  // atualização periódica das abas "ao vivo" (chamada pelo ciclo principal)
  tick(now) {
    if (this.el.hidden) return;
    // com o mouse sobre o painel (lendo uma dica, por exemplo) atualiza mais devagar
    if (now - this.tLive < (this.el.matches(':hover') ? 4000 : 1000)) return;
    this.tLive = now;
    if ((this.aba === 'aovivo' || this.aba === 'geral') && !this.apertado) {
      const foco = document.activeElement;
      if (foco && this.corpo.contains(foco) && /INPUT|SELECT|TEXTAREA/.test(foco.tagName)) return;
      this.render();
    }
  }

  // ---------------------------------------------------------------- visão geral
  geral(el) {
    const e = this.e, c = this.c, t = e.t;
    const fase = e.fase(t);
    const ativas = e.ativas();
    const L0 = tLargada(c);
    const bairros = new Set(ativas.map((r) => r.bairro)).size;
    const idade = ativas.length ? ativas.reduce((a, r) => a + r.idade, 0) / ativas.length : 0;
    const frota = new Simulacao(e, this.app.dados).frotaRecomendada();
    el.append(
      h('div.fase-linha', null, h(`span.chip.${FASES[fase].cor}`, null, FASES[fase].nome),
        h('span', null, t < L0 ? `Largada em ${fmtDur(L0 - t)} · ${fmtDataHora(L0)}` : `Largada foi em ${fmtDataHora(L0)}`)),
      h('div.kpis', null,
        this.kpi('Inscritos', nf(e.ativasN), `de ${nf(c.vagas)} vagas · só moradores de Taubaté`),
        this.kpi('Bairros de Taubaté', nf(bairros), `de ${this.app.dados.rj.bairros_taubate.length} bairros`),
        this.kpi('Idade média', ativas.length ? `${nf(idade)} anos` : '—', 'mínimo 16 anos'),
        this.kpi('Ônibus de volta', nf(c.logistica.voltaFrota || frota.recomendada), c.logistica.voltaFrota ? 'frota definida por você' : `recomendado para ${nf(frota.precisa)} pessoas`)),
      medidor(e.ativasN, c.vagas, { rotulo: 'Vagas preenchidas' }),
    );
    // marcos com botão de pular
    const marcos = [
      ['Abertura das inscrições', c.inscAbre], ['Encerramento das inscrições', c.inscFecha], ['Concentração e cerimônia de abertura', tConcentracao(c)],
      ['Largada no Jardim Gurilândia', L0], ['Tempo limite (ônibus vassoura chega)', tLimite(c)], ['Cerimônia de encerramento no Center Vale', tEncerramento(c)],
      ['Última partida dos ônibus de volta', tVolta(c, 'voltaUltima')],
    ];
    el.append(h('h3', null, 'Calendário do evento'), h('ul.marcos', null, marcos.map(([nome, tm]) => h('li', { class: tm <= t ? 'passou' : '' },
      h('span.quando', null, fmtDataHora(tm)), h('span.nome', null, nome),
      tm > t ? h('button.btn-mini', { onclick: () => this.app.pular(tm - (nome.startsWith('Largada') ? 2 * MIN : 0)), title: 'Avançar o relógio do jogo até aqui' }, 'Pular para cá') : h('span.feito', null, '✓ passou')))));
    // checagem da logística
    const lg = c.logistica, Lr = this.app.dados.rota.L;
    const cob = (n, ref, nome) => {
      const esp = n > 0 ? Lr / n : Infinity;
      const tipo = n >= ref ? 'bom' : n >= ref * 0.75 ? 'aviso' : n >= ref * 0.5 ? 'critico' : 'critico';
      return h('li', null, status(tipo, `${nome}: ${nf(n)} (${n > 0 ? `um a cada ${nf(esp)} m` : 'nenhum'})${n < ref ? ` · estimativa: ${ref}` : ''}`));
    };
    el.append(h('h3', null, 'Pontos de apoio na rota (50 km)'), h('ul.checks', null,
      cob(lg.agua, 200, 'Doadores de água'), cob(lg.alimento, 185, 'Doadores de alimento saudável'), cob(lg.medicacao, 140, 'Tendas de medicação'),
      h('li', null, status(lg.apoio >= 4 ? 'bom' : lg.apoio >= 2 ? 'aviso' : 'critico', `Ônibus de apoio na rota: ${lg.apoio} (um a cada ${lg.apoio ? nf(Lr / lg.apoio / 1000, 1) : '—'} km)`)),
      h('li', null, status((lg.voltaFrota || frota.recomendada) >= frota.recomendada ? 'bom' : 'aviso', `Ônibus de volta para Taubaté: ${nf(lg.voltaFrota || frota.recomendada)} (recomendado: ${frota.recomendada})`))));
    el.append(h('div.acoes', null,
      h('button.btn', { onclick: () => this.mostrar('calendario') }, 'Definir datas'),
      h('button.btn', { onclick: () => this.mostrar('inscricoes') }, 'Ver inscrições'),
      h('button.btn', { onclick: () => this.mostrar('aovivo') }, 'Acompanhar ao vivo')));
    el.append(h('h3', null, 'Edições'), h('p.nota', null, `Esta é a ${e.d.edicao || 1}ª edição. Tudo fica salvo neste navegador.`),
      h('div.acoes', null,
        h('button.btn' + (fase === 'fim' ? '.prim' : ''), { onclick: async () => {
          if (fase !== 'fim' && !(await confirmar(this.root, 'As inscrições desta edição serão descartadas. Os resultados já concluídos ficam no histórico.',
            { titulo: 'Criar uma nova edição agora?', sim: 'Criar nova edição', perigo: true }))) return;
          this.e.novaEdicao(); this.app.avisar('Nova edição criada. Defina o calendário!', 'bom'); this.mostrar('calendario');
        } }, 'Criar nova edição'),
        h('button.btn.perigo', { onclick: async () => {
          if (!(await confirmar(this.root, 'Inscrições, histórico de edições e o seu caminhante salvos neste navegador serão apagados.',
            { titulo: 'Apagar todo o progresso?', sim: 'Apagar tudo', perigo: true }))) return;
          this.e.apagarTudo(); this.app.avisar('Tudo apagado. Começando do zero.', 'info'); this.render();
        } }, 'Apagar tudo')));
    this.historico(el);
  }

  kpi(rot, val, sub) { return h('div.kpi', null, h('span.kpi-rot', null, rot), h('strong.kpi-val', null, val), h('small', null, sub)); }

  // ---------------------------------------------------------------- calendário
  calendario(el) {
    const c = this.c, t = this.e.t;
    const f = {
      abreD: h('input', { type: 'date', value: paraInputData(c.inscAbre) }), abreH: h('input', { type: 'time', value: paraInputHora(c.inscAbre) }),
      fechaD: h('input', { type: 'date', value: paraInputData(c.inscFecha) }), fechaH: h('input', { type: 'time', value: paraInputHora(c.inscFecha) }),
      dia: h('input', { type: 'date', value: paraInputData(c.dia) }), largada: h('input', { type: 'time', value: c.largada, step: 300 }),
      enc: h('input', { type: 'time', value: c.encerramento, step: 300 }), limite: h('input', { type: 'number', min: 10, max: 15, step: 0.5, value: c.limiteH }),
      vagas: h('input', { type: 'number', min: 100, max: 5000, step: 50, value: c.vagas }),
      div: h('select', null, [['baixa', 'Baixa'], ['normal', 'Normal'], ['alta', 'Alta']].map(([v, n]) => h('option', { value: v, selected: c.divulgacao === v }, n))),
    };
    const travado = t >= c.inscAbre;
    if (travado) { f.abreD.disabled = true; f.abreH.disabled = true; }
    if (t >= tConcentracao(c)) { f.dia.disabled = true; f.largada.disabled = true; }
    const erros = h('ul.erros', { 'aria-live': 'polite' });
    const aplicar = () => {
      erros.innerHTML = '';
      const n = {
        inscAbre: travado ? c.inscAbre : deInput(f.abreD.value, f.abreH.value), inscFecha: deInput(f.fechaD.value, f.fechaH.value),
        dia: deInput(f.dia.value, '00:00'), largada: f.largada.value, encerramento: f.enc.value, limiteH: Number(f.limite.value),
      };
      if ([n.inscAbre, n.inscFecha, n.dia].some((x) => !isFinite(x))) { erros.append(h('li', null, 'Preencha todas as datas.')); return; }
      const res = this.e.aplicarCalendario(n);
      if (res.length) { for (const r of res) erros.append(h('li', null, status('critico', r))); return; }
      const vagas = Math.round(Number(f.vagas.value));
      if (vagas !== c.vagas) {
        if (vagas < this.e.ativasN) { erros.append(h('li', null, status('aviso', `Há ${nf(this.e.ativasN)} inscritos: as vagas não podem ficar abaixo disso.`))); }
        else this.e.setConfig('vagas', vagas);
      }
      if (f.div.value !== c.divulgacao && t < c.inscFecha) this.e.setConfig('divulgacao', f.div.value);
      this.e.salvar(true);
      this.app.aposConfig?.();
      this.app.avisar('Calendário salvo.', 'bom');
      this.render();
    };
    el.append(
      h('p.intro', null, 'Defina quando as inscrições abrem e fecham e o dia e o horário da grande caminhada. As inscrições são gratuitas (no jogo, pelo site simulado) e só para moradores de Taubaté.'),
      h('fieldset', null, h('legend', null, 'Inscrições'),
        h('div.linha2', null, campo('Abertura (data)', f.abreD, travado ? 'Já abriram: não muda mais.' : ''), campo('Horário', f.abreH)),
        h('div.linha2', null, campo('Encerramento (data)', f.fechaD), campo('Horário', f.fechaH)),
        h('div.linha2', null, campo('Vagas', f.vagas, 'Limite de inscritos'), campo('Divulgação', f.div, 'Muda a procura pelas inscrições'))),
      h('fieldset', null, h('legend', null, 'Grande caminhada'),
        h('div.linha2', null, campo('Dia da caminhada', f.dia, partes(c.dia).dow === 0 ? 'Domingo: menos trânsito.' : ''), campo('Horário da largada', f.largada, 'Entre 04:00 e 10:00 (calor!)')),
        h('div.linha2', null, campo('Tempo limite (horas)', f.limite, 'Depois disso o ônibus vassoura recolhe'), campo('Cerimônia de encerramento', f.enc, 'No Center Vale, depois do tempo limite'))),
      erros,
      h('div.acoes', null, h('button.btn.prim', { onclick: aplicar }, 'Salvar calendário')),
      h('h3', null, 'Resumo'),
      h('ul.marcos', null,
        h('li', null, h('span.quando', null, fmtDataHora(c.inscAbre)), h('span.nome', null, 'Inscrições abrem')),
        h('li', null, h('span.quando', null, fmtDataHora(c.inscFecha)), h('span.nome', null, `Inscrições fecham (${fmtDur(c.inscFecha - c.inscAbre)} de inscrições)`)),
        h('li', null, h('span.quando', null, fmtDataHora(tConcentracao(c))), h('span.nome', null, 'Concentração e cerimônia de abertura (Jardim Gurilândia)')),
        h('li', null, h('span.quando', null, fmtDataHora(tLargada(c))), h('span.nome', null, 'Largada')),
        h('li', null, h('span.quando', null, fmtDataHora(tEncerramento(c))), h('span.nome', null, 'Cerimônia de encerramento (Center Vale Shopping)'))),
    );
  }

  // ---------------------------------------------------------------- inscrições
  filtradas() {
    const { q, bairro, status: st } = this.filtro;
    const qq = q.trim().toLowerCase();
    return this.e.d.insc.filter((r) => (st === 'todas' || r.status === st) && (!bairro || r.bairro === bairro) &&
      (!qq || r.nome.toLowerCase().includes(qq) || peito(r.peito).includes(qq)));
  }

  inscricoes(el) {
    const e = this.e, c = this.c;
    const todas = e.d.insc;
    const ativas = e.ativas();
    if (!todas.length) {
      el.append(h('p.intro', null, e.t < c.inscAbre ? `As inscrições abrem em ${fmtDataHora(c.inscAbre)}. Use os botões de velocidade do tempo (em cima) ou "Pular" para avançar.` : 'Nenhuma inscrição ainda.'));
      if (e.t < c.inscAbre) el.append(h('button.btn', { onclick: () => this.app.pular(c.inscAbre + MIN) }, 'Pular para a abertura das inscrições'));
      return;
    }
    const canc = todas.length - ativas.length;
    el.append(h('div.kpis', null,
      this.kpi('Ativas', nf(e.ativasN), `${nf(e.vagasRestantes())} vagas restantes`),
      this.kpi('Canceladas', nf(canc), 'pelo participante ou por você'),
      this.kpi('Recebidas', nf(todas.length), e.t < c.inscFecha ? `inscrições até ${fmtDataCurta(c.inscFecha)}` : 'inscrições encerradas')));
    // gráficos
    const g = h('div.graficos');
    el.append(g);
    const porDia = new Map();
    const d0 = inicioDoDia(c.inscAbre), dFim = inicioDoDia(Math.min(e.t, c.inscFecha));
    for (let d = d0; d <= dFim; d += D) porDia.set(d, 0);
    for (const r of todas) { const d = inicioDoDia(r.quando); porDia.set(d, (porDia.get(d) || 0) + 1); }
    grafico(g, { titulo: 'Inscrições recebidas por dia', desc: 'muita procura na abertura e na última semana', unidade: 'inscrições',
      dados: [...porDia.entries()].sort((a, b) => a[0] - b[0]).map(([d, v]) => ({ rot: fmtDataCurta(d), val: v })) });
    const pb = new Map();
    for (const r of ativas) pb.set(r.bairro, (pb.get(r.bairro) || 0) + 1);
    grafico(g, { titulo: 'Bairros de Taubaté com mais inscritos', desc: '12 primeiros', orient: 'h', unidade: 'inscritos',
      dados: [...pb.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([b, v]) => ({ rot: b, val: v })) });
    const faixas = [[16, 24], [25, 34], [35, 44], [45, 54], [55, 64], [65, 99]];
    grafico(g, { titulo: 'Inscritos por faixa de idade', unidade: 'inscritos', altura: 150,
      dados: faixas.map(([a, b]) => ({ rot: b === 99 ? `${a}+` : `${a}–${b}`, val: ativas.filter((r) => r.idade >= a && r.idade <= b).length })) });
    // filtros e tabela
    const bairrosLista = [...new Set(todas.map((r) => r.bairro))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const q = h('input', { type: 'search', placeholder: 'Buscar por nome ou nº de peito', value: this.filtro.q, 'aria-label': 'Buscar inscrição' });
    const sb = h('select', { 'aria-label': 'Filtrar por bairro' }, h('option', { value: '' }, 'Todos os bairros'), bairrosLista.map((b) => h('option', { value: b, selected: this.filtro.bairro === b }, b)));
    const ss = h('select', { 'aria-label': 'Filtrar por situação' }, [['ativa', 'Ativas'], ['cancelada', 'Canceladas'], ['todas', 'Todas']].map(([v, n]) => h('option', { value: v, selected: this.filtro.status === v }, n)));
    const tabelaBox = h('div.tabela-box');
    const desenharTabela = () => {
      const lista = this.filtradas();
      const porPag = 40;
      const pags = Math.max(1, Math.ceil(lista.length / porPag));
      this.pag = Math.min(this.pag, pags - 1);
      const pg = lista.slice(this.pag * porPag, (this.pag + 1) * porPag);
      tabelaBox.innerHTML = '';
      tabelaBox.append(h('table.tabela', null,
        h('thead', null, h('tr', null, ['Nº', 'Nome', 'Idade', 'Bairro', 'Inscrição', 'Preparo', 'Situação', ''].map((x) => h('th', null, x)))),
        h('tbody', null, pg.map((r) => h('tr', { class: r.jogador ? 'voce' : '' },
          h('td.num', null, peito(r.peito)), h('td', null, r.nome, r.jogador ? h('span.tag', null, 'você') : null), h('td.num', null, r.idade), h('td', null, r.bairro),
          h('td', null, fmtDataCurta(r.quando)), h('td.num', null, pct(r.preparo ?? 0)),
          h('td', null, r.status === 'ativa' ? 'Ativa' : `Cancelada${r.canceladaPor === 'dono' ? ' (por você)' : ''}`),
          h('td', null, r.status === 'ativa'
            ? (e.t < tConcentracao(c) ? h('button.btn-mini.perigo', { onclick: async () => {
              if (!(await confirmar(this.root, `Inscrição nº ${peito(r.peito)}: ${r.nome}. Dá para reativar depois, enquanto houver vaga.`,
                { titulo: 'Cancelar esta inscrição?', sim: 'Cancelar inscrição', nao: 'Manter', perigo: true }))) return;
              e.cancelar(r.id); desenharTabela();
            } }, 'Cancelar') : null)
            : (e.t < tConcentracao(c) && e.vagasRestantes() > 0 ? h('button.btn-mini', { onclick: () => { e.reativar(r.id); desenharTabela(); } }, 'Reativar') : null)))))),
      h('div.paginas', null,
        h('button.btn-mini', { disabled: this.pag <= 0, onclick: () => { this.pag--; desenharTabela(); } }, '‹ Anterior'),
        h('span', null, `${nf(lista.length)} inscrições · página ${this.pag + 1} de ${pags}`),
        h('button.btn-mini', { disabled: this.pag >= pags - 1, onclick: () => { this.pag++; desenharTabela(); } }, 'Próxima ›')));
    };
    q.addEventListener('input', () => { this.filtro.q = q.value; this.pag = 0; desenharTabela(); });
    sb.addEventListener('change', () => { this.filtro.bairro = sb.value; this.pag = 0; desenharTabela(); });
    ss.addEventListener('change', () => { this.filtro.status = ss.value; this.pag = 0; desenharTabela(); });
    el.append(h('h3', null, 'Lista de inscrições'),
      h('div.barra-filtros', null, q, sb, ss, h('button.btn', { onclick: () => this.csv() }, 'Exportar CSV')),
      h('p.nota', null, 'Todos os inscritos moram em Taubaté (regra do evento). Inscrições simuladas pelo jogo, com nomes fictícios.'),
      tabelaBox);
    desenharTabela();
  }

  csv() {
    const cab = ['numero_peito', 'nome', 'idade', 'cidade', 'bairro', 'data_inscricao', 'preparo', 'camiseta', 'medicacao_continua', 'situacao', 'cancelada_em'];
    const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const linhas = this.filtradas().map((r) => [peito(r.peito), r.nome, r.idade, 'Taubaté', r.bairro, fmtDataHora(r.quando), pct(r.preparo ?? 0), r.camiseta, r.medicacao ? 'sim' : 'não',
      r.status, r.canceladaEm ? fmtDataHora(r.canceladaEm) : ''].map(q).join(';'));
    const txt = [cab.join(';'), ...linhas].join('\r\n');
    if (emQuadro) { // download bloqueado no quadro: mostra o CSV para copiar
      telaCopiar(this.root, { titulo: 'Exportar inscrições (CSV)', texto: txt, avisar: this.app.avisar,
        nota: `${nf(linhas.length)} inscrições (filtro atual), separadas por ponto e vírgula. Copie e cole numa planilha.` });
      return;
    }
    baixar(`inscricoes-caminhada-center-vale-${paraInputData(this.e.t)}.csv`, '\ufeff' + txt);
    this.app.avisar(`CSV com ${nf(linhas.length)} inscrições exportado.`, 'bom');
  }

  // ---------------------------------------------------------------- logística
  logistica(el) {
    const c = this.c, lg = c.logistica, Lr = this.app.dados.rota.L;
    const num = (v, min, max, step = 1) => h('input', { type: 'number', min, max, step, value: v });
    const f = {
      agua: num(lg.agua, 0, 600), alimento: num(lg.alimento, 0, 600), medicacao: num(lg.medicacao, 0, 400), apoio: num(lg.apoio, 0, 20),
      capacidade: num(lg.capacidade, 20, 60), voltaFrota: num(lg.voltaFrota, 0, 200), voltaPrimeira: h('input', { type: 'time', value: lg.voltaPrimeira, step: 300 }),
      voltaIntervalo: num(lg.voltaIntervalo, 10, 90, 5), voltaUltima: h('input', { type: 'time', value: lg.voltaUltima, step: 300 }), proprios: num(lg.proprios, 0, 90),
    };
    const esp = (k, ref) => { const n = Number(f[k].value); return n > 0 ? `um a cada ${nf(Lr / n)} m · estimativa do evento: ${ref}` : 'nenhum na rota!'; };
    const info = { agua: h('small.dica'), alimento: h('small.dica'), medicacao: h('small.dica') };
    const atualizarInfo = () => { info.agua.textContent = esp('agua', 200); info.alimento.textContent = esp('alimento', 185); info.medicacao.textContent = esp('medicacao', 140); };
    for (const k of ['agua', 'alimento', 'medicacao']) f[k].addEventListener('input', atualizarInfo);
    atualizarInfo();
    const sim = new Simulacao(this.e, this.app.dados);
    const fr = sim.frotaRecomendada();
    const erros = h('ul.erros');
    const aplicar = () => {
      erros.innerHTML = '';
      const v = Object.fromEntries(Object.entries(f).map(([k, inp]) => [k, inp.type === 'time' ? inp.value : Number(inp.value)]));
      const hm = (s) => { const [a, b] = s.split(':').map(Number); return a * 60 + b; };
      if (hm(v.voltaUltima) <= hm(v.voltaPrimeira)) erros.append(h('li', null, status('critico', 'A última partida precisa ser depois da primeira.')));
      for (const k of ['agua', 'alimento', 'medicacao', 'apoio', 'capacidade', 'voltaFrota', 'voltaIntervalo', 'proprios']) if (!isFinite(v[k]) || v[k] < 0) erros.append(h('li', null, status('critico', 'Confira os números.')));
      if (erros.children.length) return;
      for (const [k, x] of Object.entries(v)) this.e.setConfig(`logistica.${k}`, typeof x === 'number' ? Math.round(x) : x);
      this.e.log(`Logística atualizada: ${v.agua} pontos de água, ${v.alimento} de alimento, ${v.medicacao} tendas de medicação, ${v.apoio} ônibus de apoio.`, 'info');
      this.e.salvar(true);
      this.app.aposLogistica?.();
      this.app.avisar('Logística salva. As tendas na rota foram atualizadas.', 'bom');
      this.render();
    };
    // horários de partida
    const parts = [];
    for (let tm = tVolta(c, 'voltaPrimeira'); tm <= tVolta(c, 'voltaUltima'); tm += lg.voltaIntervalo * MIN) parts.push(fmtHora(tm));
    el.append(
      h('p.intro', null, 'Estimativas do evento: 200 doadores de água, 185 doadores de alimentos saudáveis e 140 tendas de medicação ao longo dos 50 km. Ajuste e veja o efeito no dia da caminhada.'),
      h('fieldset', null, h('legend', null, 'Pontos de apoio na rota'),
        h('div.linha3', null, campo('Doadores de água', f.agua, '', ''), campo('Alimento saudável', f.alimento), campo('Tendas de medicação', f.medicacao)),
        h('div.linha3', null, info.agua, info.alimento, info.medicacao),
        h('div.linha2', null, campo('Ônibus de apoio na rota', f.apoio, 'Recolhem quem passar mal ou desistir; um por trecho'))),
      h('fieldset', null, h('legend', null, 'Ônibus de volta para Taubaté'),
        h('div.linha3', null, campo('Lugares por ônibus', f.capacidade), campo('Frota (0 = automática)', f.voltaFrota, `Recomendado: ${fr.recomendada} ônibus`), campo('Voltam por conta própria (%)', f.proprios)),
        h('div.linha3', null, campo('Primeira partida', f.voltaPrimeira), campo('Intervalo (min)', f.voltaIntervalo), campo('Última partida', f.voltaUltima))),
      erros,
      h('div.acoes', null, h('button.btn.prim', { onclick: aplicar }, 'Salvar logística')),
      h('h3', null, 'Cálculo da frota de volta'),
      h('ul.checks', null,
        h('li', null, `Precisam de ônibus: ~${nf(fr.precisa)} pessoas (inscritos presentes menos quem volta por conta própria).`),
        h('li', null, `Viagem Center Vale → Taubaté pela Via Dutra: ~${fr.viagemMin} min; ciclo de ida e volta com embarque: ~${fr.ciclo} min.`),
        h('li', null, `${fr.partidas} partidas programadas; cada ônibus faz até ${fr.viagensPorOnibus} viagens. Pico depois da cerimônia de encerramento (embarque coletivo).`),
        h('li', null, h('strong', null, `Frota recomendada: ${fr.recomendada} ônibus de ${lg.capacidade} lugares.`))),
      h('p.nota', null, `Partidas: ${parts.join(' · ')}. Durante a cerimônia de encerramento as partidas esperam o momento do embarque; se ainda houver gente depois da última, saem viagens extras.`),
    );
  }

  // ---------------------------------------------------------------- cerimônias
  cerimonias(el) {
    const c = this.c, t = this.e.t;
    const editor = (tipo, titulo, refTxt, padrao) => {
      const lista = c.cerimonias[tipo].map((x) => ({ ...x }));
      const box = h('div.prog');
      const desenhar = () => {
        box.innerHTML = '';
        lista.sort((a, b) => a.min - b.min);
        lista.forEach((it, i) => {
          const m = h('input', { type: 'number', step: 1, value: it.min, 'aria-label': 'Minuto', min: tipo === 'abertura' ? -180 : 0, max: tipo === 'abertura' ? 0 : 120 });
          const tx = h('input', { type: 'text', value: it.txt, 'aria-label': 'Atividade', maxlength: 90 });
          m.addEventListener('change', () => { it.min = Number(m.value); });
          tx.addEventListener('input', () => { it.txt = tx.value; });
          const flags = [it.contagem && 'contagem regressiva', it.doadores && 'telão: doadores', it.podio && 'pódio', it.homenagem && 'homenagens', it.fogos && 'fogos'].filter(Boolean);
          box.append(h('div.prog-item', null, h('span.prog-hora', null, fmtHora((tipo === 'abertura' ? tLargada(c) : tEncerramento(c)) + it.min * MIN)), m, tx,
            flags.length ? h('small.tag', null, flags.join(' · ')) : null,
            it.min === 0 && tipo === 'abertura' ? null : h('button.btn-mini.perigo', { onclick: () => { lista.splice(i, 1); desenhar(); }, 'aria-label': 'Remover' }, '×')));
        });
      };
      desenhar();
      const salvar = () => {
        if (tipo === 'abertura' && !lista.some((x) => x.min === 0)) lista.push({ min: 0, txt: 'Largada!', pose: 'andar' });
        this.e.setConfig(`cerimonias.${tipo}`, lista.map((x) => ({ ...x, min: Math.round(x.min), txt: x.txt.trim() || '—' })));
        this.e.salvar(true);
        this.app.avisar(`Programação da ${titulo.toLowerCase()} salva.`, 'bom');
        this.render();
      };
      const ativa = this.app.cer.ativa(t, tipo);
      const ini = this.app.cer.inicio(tipo);
      return h('fieldset', null, h('legend', null, titulo), h('p.nota', null, refTxt), box,
        h('div.acoes', null,
          h('button.btn-mini', { onclick: () => { lista.push({ min: tipo === 'abertura' ? -10 : 40, txt: 'Nova atividade', pose: 'aplaudir' }); desenhar(); } }, '+ Atividade'),
          h('button.btn-mini', { onclick: () => { lista.splice(0, lista.length, ...padrao.map((x) => ({ ...x }))); desenhar(); } }, 'Restaurar padrão'),
          h('button.btn.prim', { onclick: salvar }, 'Salvar'),
          ativa ? h('button.btn', { onclick: () => { this.app.assistirCerimonia(tipo); } }, '▶ Assistir agora')
            : ini > t ? h('button.btn', { onclick: () => { this.app.pular(ini); this.app.assistirCerimonia(tipo); } }, 'Pular e assistir') : h('span.feito', null, '✓ já aconteceu')));
    };
    const fogos = h('input', { type: 'checkbox', checked: c.cerimonias.fogos });
    fogos.addEventListener('change', () => { this.e.setConfig('cerimonias.fogos', fogos.checked); this.e.salvar(true); });
    el.append(
      h('p.intro', null, 'Duas cerimônias: a de abertura, na concentração do Jardim Gurilândia antes da largada, e a de encerramento, quando os caminhantes chegam ao Center Vale Shopping. O telão do palco, a plateia e as câmeras seguem esta programação.'),
      editor('abertura', 'Cerimônia de abertura', `Minutos em relação à largada (${c.largada}). Negativo = antes.`, PROGRAMA_ABERTURA),
      editor('encerramento', 'Cerimônia de encerramento', `Minutos a partir de ${c.encerramento} (horário definido no Calendário).`, PROGRAMA_ENCERRAMENTO),
      h('label.check', null, fogos, ' Show de fogos no encerramento (à noite)'),
    );
  }

  // ---------------------------------------------------------------- ao vivo e ranking
  aoVivo(el) {
    const e = this.e, c = this.c, t = e.t;
    const sim = this.app.getSim();
    const L0 = tLargada(c);
    if (!sim?.pronta) {
      el.append(h('p.intro', null, `A simulação começa na concentração, ${fmtDataHora(tConcentracao(c))} (faltam ${fmtDur(tConcentracao(c) - t)}).`),
        h('button.btn.prim', { onclick: () => this.app.pular(tConcentracao(c)) }, 'Pular para a concentração'));
      this.historico(el);
      return;
    }
    const s = sim.cont || sim.stats();
    const k = s.porEstado;
    el.append(h('div.kpis.k4', null,
      this.kpi('Na rota', nf(k[EST.andando] + k[EST.descanso]), `${nf(k[EST.descanso])} descansando nas paradas`),
      this.kpi('Aguardando apoio', nf(k[EST.aguardando]), `${nf(k[EST.apoio])} nos ônibus de apoio`),
      this.kpi('Chegaram a pé', nf(s.aPe), `${nf(s.apoioChegou)} chegaram de ônibus de apoio`),
      this.kpi('Voltando para Taubaté', nf(s.noOnibusVolta), `${nf(s.esperandoVolta)} na fila · ${nf(s.emCasa)} em casa`)));
    if (t < L0) el.append(h('p.nota', null, `Concentração: ${nf(k[EST.arena])} caminhantes na arena, ${nf(k[EST.aCaminho])} a caminho. Largada às ${c.largada}.`));
    const g = h('div.graficos');
    el.append(g);
    grafico(g, { titulo: 'Caminhantes por trecho da rota', desc: 'a cada 5 km', unidade: 'pessoas', altura: 150,
      dados: porTrecho(s.trechos, this.app.dados.rota.L) });
    const lider = s.lider >= 0 ? sim.regs[s.lider] : null;
    el.append(h('div.acoes', null,
      lider ? h('button.btn', { onclick: () => this.app.seguirLider() }, `Seguir o pelotão da frente (km ${nf(s.liderS / 1000, 1)})`) : null,
      sim.vassoura.ativo ? h('button.btn', { onclick: () => this.app.seguirVassoura() }, `Seguir o ônibus vassoura (km ${nf(sim.vassoura.s / 1000, 1)})`) : null,
      h('button.btn', { onclick: () => this.app.camera('chegada') }, 'Ver a chegada')));
    // ônibus
    const viag = sim.viagens.filter((v) => !v.chegou).length;
    const fim = sim.fimVolta();
    el.append(h('h3', null, 'Ônibus'), h('ul.checks', null,
      h('li', null, `Apoio na rota: ${sim.apoio.map((b, i) => `${i + 1}: ${['no ponto', 'buscando', 'levando à chegada', 'voltando'][b.estado]}${b.carga.length ? ` (${b.carga.length})` : ''}`).join(' · ') || 'nenhum'}`),
      h('li', null, `Volta para Taubaté: ${sim.volta.length} ônibus · ${viag} em viagem · ${sim.viagens.length} viagens feitas${fim ? ` · último chega ${fmtHora(fim)}` : ''}`),
      s.esperandoVolta > 0 && t > tVolta(c, 'voltaPrimeira') ? h('li', null, status(s.esperandoVolta > c.logistica.capacidade * 3 ? 'aviso' : 'info', `${nf(s.esperandoVolta)} pessoas esperando ônibus de volta`)) : null));
    // ranking
    const res = sim.resultados(this.app.resultadoJogador());
    el.append(h('h3', null, 'Ranking: tempos mais rápidos (a pé)'));
    if (!res.length) el.append(h('p.nota', null, t < L0 ? 'O ranking aparece quando os primeiros chegarem ao Center Vale.' : 'Ninguém chegou ainda.'));
    else {
      const jog = res.find((r) => r.jogador);
      const top = res.slice(0, 30);
      if (jog && !top.includes(jog)) top.push(jog);
      el.append(h('table.tabela', null,
        h('thead', null, h('tr', null, ['Pos.', 'Nº', 'Nome', 'Idade', 'Bairro', 'Tempo'].map((x) => h('th', null, x)))),
        h('tbody', null, top.map((r) => h('tr', { class: r.jogador ? 'voce' : '' }, h('td.num', null, `${r.pos}º`), h('td.num', null, peito(r.peito)), h('td', null, r.nome),
          h('td.num', null, r.idade ?? '—'), h('td', null, r.bairro ?? '—'), h('td.num', null, fmtTempo(r.tempo)))))),
      h('p.nota', null, `${nf(res.length)} chegadas a pé até agora. Tempo líquido: da passagem pelo pórtico de largada até a chegada.`));
    }
    this.historico(el);
  }

  historico(el) {
    const hist = this.e.d.historico || [];
    if (!hist.length) return;
    el.append(h('h3', null, 'Resultados das edições'), h('div.tabela-box', null, h('table.tabela', null,
      h('thead', null, h('tr', null, [['Edição'], ['Data'], ['Inscritos', 'num'], ['A pé', 'num', 'Chegaram a pé'], ['Apoio', 'num', 'Voltaram de ônibus de apoio'], ['Mais rápido'], ['Tempo', 'num']]
        .map(([x, cl, tt]) => h(cl ? `th.${cl}` : 'th', tt ? { title: tt } : null, x)))),
      h('tbody', null, hist.map((x) => h('tr', null, h('td.num', null, `${x.edicao}ª`), h('td', null, fmtDataCurta(x.data)), h('td.num', null, nf(x.inscritos)), h('td.num', null, nf(x.aPe)),
        h('td.num', null, x.apoio != null ? nf(x.apoio) : '—'), h('td', null, x.top?.[0]?.nome ?? '—'), h('td.num', null, x.top?.[0] ? fmtTempo(x.top[0].tempo) : '—')))))));
  }

  // ---------------------------------------------------------------- regras
  regras(el) {
    const c = this.c, lg = c.logistica;
    const paradas = this.app.dados.rota.paradas;
    el.append(
      h('h3', null, 'Caminhada Center Vale'),
      h('p', null, `Caminhada longa de ${nf(this.app.dados.rota.L / 1000, 1)} km pela rota real: largada no Jardim Gurilândia (Taubaté) e chegada no Center Vale Shopping (São José dos Campos).`),
      h('h3', null, 'Regras do evento'),
      h('ul.regras', null,
        h('li', null, h('strong', null, 'Inscrição gratuita'), ' pelo site do Center Vale Shopping (no jogo: um site simulado, que não envia dados a lugar nenhum).'),
        h('li', null, h('strong', null, 'Apenas moradores de Taubaté'), ' podem se inscrever.'),
        h('li', null, h('strong', null, 'Treine caminhadas'), ' antes do evento: 50 km pedem preparo.'),
        h('li', null, h('strong', null, 'Água:'), ` ${nf(lg.agua)} doadores de água ao longo da rota, e leve a sua garrafa.`),
        h('li', null, h('strong', null, 'Medicação:'), ` ${nf(lg.medicacao)} tendas de medicação; quem usa medicação contínua deve levá-la e tomar no horário.`),
        h('li', null, h('strong', null, 'Alimento saudável:'), ` ${nf(lg.alimento)} doadores de alimentos saudáveis (frutas, barras de cereal).`),
        h('li', null, h('strong', null, 'Ônibus de apoio:'), ` ${lg.apoio} ônibus na rota para quem passar mal ou desistir, e o ônibus vassoura no tempo limite (${c.limiteH} h).`),
        h('li', null, h('strong', null, 'Volta para casa:'), ' ônibus de apoio levam os caminhantes do Center Vale de volta para Taubaté.'),
        h('li', null, h('strong', null, 'Duas cerimônias:'), ' abertura antes da largada e encerramento na chegada ao Center Vale.')),
      h('h3', null, 'Paradas'),
      h('ol.paradas', null, paradas.map((p) => h('li', null, h('strong', null, p.nome), ` · km ${nf(p.km, 1)}`, p.descricao ? h('small', null, ` — ${p.descricao}`) : null))),
      h('p.nota', null, 'Jogo de simulação sem vínculo com o Center Vale Shopping, Taubaté Shopping, Nestlé, Havan ou qualquer outra empresa ou local citado; os nomes servem só como referência geográfica. Nenhum dado sai do seu navegador.'),
    );
  }
}
