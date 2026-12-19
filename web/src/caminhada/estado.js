// Estado do evento (salvo no navegador): calendário, vagas, logística, programação das cerimônias,
// inscrições (simuladas + a do jogador), dados do caminhante e o registro de acontecimentos.
import { Relogio, deLocal, partes, fmtDataHora } from './relogio.js';
import { candidato, esperadas, instante, DIVULGACAO, BASE_PROCURA } from './inscricoes.js';
import { apagarLocal } from './armazem.js';

export const CHAVE = 'caminhadaCenterVale.v1';
const MIN = 60e3, H = 3600e3, D = 24 * H;
const hm = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return ((h || 0) * 60 + (m || 0)) * MIN; };

export const PROGRAMA_ABERTURA = [
  { min: -75, txt: 'Concentração aberta: entrega de camisetas e números de peito', pose: 'parado' },
  { min: -40, txt: 'Boas-vindas aos caminhantes', pose: 'aplaudir' },
  { min: -32, txt: 'Aquecimento e alongamento coletivo', pose: 'alongar' },
  { min: -20, txt: 'Homenagem aos doadores e voluntários', pose: 'aplaudir', doadores: true },
  { min: -12, txt: 'Orientações: água, medicação, alimentação saudável e ônibus de apoio', pose: 'parado' },
  { min: -5, txt: 'Foto oficial de todos os caminhantes', pose: 'torcer' },
  { min: -1, txt: 'Contagem regressiva', pose: 'torcer', contagem: true },
  { min: 0, txt: 'Largada!', pose: 'andar' },
];
export const PROGRAMA_ENCERRAMENTO = [
  { min: 0, txt: 'Abertura da cerimônia de encerramento', pose: 'aplaudir' },
  { min: 5, txt: 'Agradecimento aos voluntários e doadores', pose: 'aplaudir', doadores: true },
  { min: 12, txt: 'Premiação: os 3 tempos mais rápidos', pose: 'torcer', podio: true },
  { min: 22, txt: 'Homenagem ao caminhante mais experiente e ao mais jovem', pose: 'aplaudir', homenagem: true },
  { min: 28, txt: 'Show de luzes e fogos', pose: 'torcer', fogos: true },
  { min: 38, txt: 'Embarque nos ônibus de volta para Taubaté', pose: 'acenar' },
  { min: 45, txt: 'Fim da cerimônia', pose: 'parado', fim: true },
];

export function configPadrao(agora) {
  const p = partes(agora);
  const hoje = deLocal(p.ano, p.mes, p.dia);
  let dia = hoje + 28 * D;
  while (partes(dia).dow !== 0) dia += D;
  return {
    inscAbre: hoje + D + 9 * H,
    inscFecha: hoje + 21 * D + 23 * H + 59 * MIN,
    dia,
    largada: '06:00',
    encerramento: '19:30',
    limiteH: 13,
    vagas: 3000,
    divulgacao: 'normal',
    logistica: { agua: 200, alimento: 185, medicacao: 140, apoio: 6, voltaFrota: 0, capacidade: 46, voltaPrimeira: '13:30',
      voltaIntervalo: 30, voltaUltima: '21:30', proprios: 25 },
    cerimonias: { abertura: PROGRAMA_ABERTURA.map((x) => ({ ...x })), encerramento: PROGRAMA_ENCERRAMENTO.map((x) => ({ ...x })), fogos: true },
  };
}

export const tLargada = (c) => c.dia + hm(c.largada);
export const tEncerramento = (c) => c.dia + hm(c.encerramento);
export const tConcentracao = (c) => tLargada(c) + Math.min(-15, ...c.cerimonias.abertura.map((x) => x.min)) * MIN;
export const tLimite = (c) => tLargada(c) + c.limiteH * H;
export const tFimEncerramento = (c) => tEncerramento(c) + Math.max(30, ...c.cerimonias.encerramento.map((x) => x.min)) * MIN;
export const tVolta = (c, k) => c.dia + hm(c.logistica[k]);
// momento do embarque nos ônibus de volta (item "Embarque…" da cerimônia de encerramento)
export const tEmbarque = (c) => tEncerramento(c) + (c.cerimonias.encerramento.find((x) => /embarque/i.test(x.txt))?.min ?? 38) * MIN;

export const FASES = {
  pre: { nome: 'Antes das inscrições', cor: 'cinza' },
  inscricoes: { nome: 'Inscrições abertas', cor: 'verde' },
  preparacao: { nome: 'Inscrições encerradas · preparação', cor: 'azul' },
  abertura: { nome: 'Concentração e cerimônia de abertura', cor: 'laranja' },
  caminhada: { nome: 'Caminhada em andamento', cor: 'laranja' },
  encerramento: { nome: 'Cerimônia de encerramento', cor: 'roxo' },
  volta: { nome: 'Ônibus de volta para Taubaté', cor: 'azul' },
  fim: { nome: 'Evento concluído', cor: 'cinza' },
};

export class Estado {
  constructor(bairros, agora = Date.now()) {
    this.bairros = bairros;
    this.ouvintes = new Set();
    this.d = this.carregar() || this.novo(agora);
    this.relogio = new Relogio(this.d.relogio.t, this.d.relogio.vel);
    this.indexar();
    this.dirty = false;
    this.lastSave = 0;
  }

  novo(agora, config = null) {
    const t0 = Math.floor(agora / MIN) * MIN;
    return {
      versao: 1,
      semente: Math.floor(Math.random() * 1e6),
      edicao: 1,
      relogio: { t: t0, vel: '1x' },
      config: config || configPadrao(t0),
      insc: [],
      npcNext: 0,
      syncT: 0,
      feed: [{ t: t0, txt: 'Evento criado. Defina o calendário no Painel do Dono.', tipo: 'info' }],
      jogador: novoJogador(),
      marcos: {},
      historico: [],
    };
  }

  carregar() {
    try {
      const raw = localStorage.getItem(CHAVE);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (d.versao !== 1 || !d.config) return null;
      // campos novos com valores padrão
      const def = configPadrao(d.relogio.t);
      d.config = { ...def, ...d.config, logistica: { ...def.logistica, ...d.config.logistica }, cerimonias: { ...def.cerimonias, ...d.config.cerimonias } };
      d.jogador = { ...novoJogador(), ...d.jogador };
      d.marcos ||= {};
      d.historico ||= [];
      return d;
    } catch (e) {
      console.warn('estado salvo ilegível; começando do zero', e);
      return null;
    }
  }

  salvar(force = false) {
    const now = performance.now();
    if (!force && now - this.lastSave < 2000) { this.dirty = true; return; }
    this.lastSave = now;
    this.dirty = false;
    this.d.relogio = { t: this.relogio.t, vel: this.relogio.vel };
    try { localStorage.setItem(CHAVE, JSON.stringify(this.d)); } catch (e) { console.warn('não foi possível salvar', e); }
  }

  // nova edição: mesmo formato de evento, datas a partir de agora (tempo do jogo)
  novaEdicao() {
    const t = this.relogio.t;
    const cfg = configPadrao(t);
    const old = this.d.config;
    cfg.vagas = old.vagas; cfg.divulgacao = old.divulgacao; cfg.logistica = { ...old.logistica }; cfg.cerimonias = old.cerimonias;
    cfg.largada = old.largada; cfg.encerramento = old.encerramento; cfg.limiteH = old.limiteH;
    const ed = (this.d.edicao || 1) + 1;
    const hist = this.d.historico || [];
    const jOld = this.d.jogador;
    this.d = this.novo(t, cfg);
    this.d.edicao = ed;
    this.d.historico = hist;
    // o caminhante continua com o preparo e a mochila
    this.d.jogador.preparo = jOld.preparo;
    this.d.jogador.mochila = { ...jOld.mochila };
    this.d.jogador.treinos = (jOld.treinos || []).slice(-10);
    this.d.feed = [{ t, txt: `${ed}ª edição criada. Calendário reiniciado a partir de hoje.`, tipo: 'info' }];
    this.relogio.t = t;
    this.indexar();
    this.salvar(true);
    this.emit('reset');
  }

  apagarTudo() {
    apagarLocal(CHAVE);
    this.d = this.novo(Date.now());
    this.relogio = new Relogio(this.d.relogio.t, this.d.relogio.vel);
    this.indexar();
    this.salvar(true);
    this.emit('reset');
  }

  on(fn) { this.ouvintes.add(fn); return () => this.ouvintes.delete(fn); }
  emit(ev, data) { for (const fn of this.ouvintes) fn(ev, data); }

  get c() { return this.d.config; }
  get t() { return this.relogio.t; }

  log(txt, tipo = 'info', t = this.relogio.t) {
    this.d.feed.push({ t, txt, tipo });
    if (this.d.feed.length > 300) this.d.feed.splice(0, this.d.feed.length - 300);
    this.emit('feed', { t, txt, tipo });
  }

  // marco que só acontece uma vez (ex.: "primeira chegada")
  marco(id, txt, tipo = 'info', t) {
    if (this.d.marcos[id]) return false;
    this.d.marcos[id] = t ?? this.relogio.t;
    this.log(txt, tipo, t);
    return true;
  }

  fase(t = this.relogio.t, simFim = null) {
    const c = this.c;
    if (t < c.inscAbre) return 'pre';
    if (t < c.inscFecha) return 'inscricoes';
    if (t < tConcentracao(c)) return 'preparacao';
    if (t < tLargada(c)) return 'abertura';
    if (t < tEncerramento(c)) return 'caminhada';
    if (t < tFimEncerramento(c)) return 'encerramento';
    const fimVolta = simFim ?? (tVolta(c, 'voltaUltima') + 70 * MIN);
    if (t < Math.max(fimVolta, tFimEncerramento(c))) return 'volta';
    return 'fim';
  }

  // ---------------------------------------------------------------- inscrições
  indexar() {
    this.ativasN = 0;
    this.byId = new Map();
    this.cancelFila = [];
    for (const r of this.d.insc) {
      this.byId.set(r.id, r);
      if (r.status === 'ativa') {
        this.ativasN++;
        if (r.cancelaEm) this.cancelFila.push(r);
      }
    }
    this.cancelFila.sort((a, b) => a.cancelaEm - b.cancelaEm);
  }

  ativas() { return this.d.insc.filter((r) => r.status === 'ativa'); }
  vagasRestantes() { return Math.max(0, this.c.vagas - this.ativasN); }
  procuraTotal() { return Math.round(BASE_PROCURA * (DIVULGACAO[this.c.divulgacao] || 1)); }

  adicionar(r) {
    r.id = this.d.insc.length + 1;
    r.peito = r.id;
    this.d.insc.push(r);
    this.byId.set(r.id, r);
    this.ativasN++;
    if (r.cancelaEm) {
      let i = this.cancelFila.length;
      while (i > 0 && this.cancelFila[i - 1].cancelaEm > r.cancelaEm) i--;
      this.cancelFila.splice(i, 0, r);
    }
    for (const m of [100, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000]) {
      if (this.ativasN === m) this.marco(`insc${m}`, `${m.toLocaleString('pt-BR')} inscritos!`, 'bom', r.quando);
    }
    return r;
  }

  cancelar(id, por = 'dono', t = this.relogio.t) {
    const r = this.byId.get(id);
    if (!r || r.status !== 'ativa') return false;
    r.status = 'cancelada';
    r.canceladaEm = t;
    r.canceladaPor = por;
    this.ativasN--;
    const i = this.cancelFila.indexOf(r);
    if (i >= 0) this.cancelFila.splice(i, 1);
    if (por === 'dono') this.log(`Inscrição nº ${String(r.peito).padStart(4, '0')} (${r.nome}) cancelada pelo organizador.`, 'aviso');
    this.dirty = true;
    this.emit('insc');
    return true;
  }

  reativar(id) {
    const r = this.byId.get(id);
    if (!r || r.status !== 'cancelada' || this.vagasRestantes() <= 0) return false;
    r.status = 'ativa';
    delete r.canceladaEm; delete r.canceladaPor; delete r.cancelaEm;
    this.ativasN++;
    this.emit('insc');
    return true;
  }

  // traz as inscrições simuladas até o instante t (chegadas e cancelamentos)
  sincronizar(t = this.relogio.t) {
    const c = this.c;
    let mudou = false;
    if (t > c.inscAbre) {
      const tEnd = Math.min(t, c.inscFecha);
      const alvo = Math.floor(esperadas(c, tEnd));
      const desde = Math.max(this.d.syncT || 0, c.inscAbre);
      let guard = 0;
      while (this.d.npcNext < alvo && this.ativasN < c.vagas && guard++ < 6000) {
        const k = this.d.npcNext++;
        const cand = candidato(k, this.d.semente, this.bairros);
        const quando = Math.min(tEnd, Math.max(desde, instante(c, k + 1)));
        const dia = c.dia;
        let cancelaEm = 0;
        if (cand.cancela) cancelaEm = quando + cand.cancela * D;
        if (cancelaEm && cancelaEm >= dia) cancelaEm = 0;
        this.adicionar({ idx: k, nome: cand.nome, idade: cand.idade, bairro: cand.bairro, quando, camiseta: cand.camiseta,
          preparo: cand.preparo, medicacao: cand.medicacao, falta: cand.falta, semente: cand.semente, status: 'ativa', cancelaEm });
        mudou = true;
        if (this.ativasN >= c.vagas) this.marco('esgotado', `Vagas esgotadas (${c.vagas.toLocaleString('pt-BR')} inscritos).`, 'bom', quando);
      }
      this.d.syncT = Math.max(this.d.syncT || 0, tEnd);
    }
    while (this.cancelFila.length && this.cancelFila[0].cancelaEm <= t) {
      const r = this.cancelFila.shift();
      if (r.status === 'ativa') { this.cancelar(r.id, 'participante', r.cancelaEm); mudou = true; }
    }
    if (mudou) { this.dirty = true; this.emit('insc'); }
    return mudou;
  }

  inscreverJogador(f) {
    const r = this.adicionar({ idx: -1, nome: f.nome.trim(), idade: Number(f.idade), bairro: f.bairro, quando: this.relogio.t,
      camiseta: f.camiseta || 'M', preparo: this.d.jogador.preparo, medicacao: !!f.medicacao, falta: 1, semente: 0.5, status: 'ativa',
      jogador: true, cep: f.cep || '' });
    this.d.jogador.inscricao = r.id;
    this.d.jogador.nome = r.nome;
    this.log(`Você se inscreveu! Número de peito ${String(r.peito).padStart(4, '0')}.`, 'bom');
    this.salvar(true);
    this.emit('insc');
    return r;
  }

  jogadorInscricao() {
    const id = this.d.jogador.inscricao;
    const r = id ? this.byId.get(id) : null;
    return r && r.status === 'ativa' ? r : null;
  }

  // ---------------------------------------------------------------- calendário
  // valida e aplica um novo calendário; devolve lista de erros (vazia = ok)
  aplicarCalendario(n) {
    const erros = [];
    const t = this.relogio.t;
    const c = this.c;
    const largada = n.dia + hm(n.largada), enc = n.dia + hm(n.encerramento);
    const travadoInsc = t >= c.inscAbre; // não dá para mudar o passado
    if (!(n.inscAbre < n.inscFecha)) erros.push('O encerramento das inscrições precisa ser depois da abertura.');
    if (n.inscFecha > largada - 6 * H) erros.push('As inscrições precisam encerrar pelo menos 6 horas antes da largada.');
    if (travadoInsc && n.inscAbre !== c.inscAbre) erros.push('As inscrições já abriram: a data de abertura não pode mais mudar.');
    if (!travadoInsc && n.inscAbre < t) erros.push('A abertura das inscrições não pode ficar no passado.');
    if (n.inscFecha < t && n.inscFecha !== c.inscFecha) erros.push('O encerramento das inscrições não pode ficar no passado.');
    if (t >= tConcentracao(c) && (n.dia !== c.dia || n.largada !== c.largada)) erros.push('O dia da caminhada já começou: data e horário da largada estão travados.');
    else if (largada < t + 2 * H) erros.push('A largada precisa ser pelo menos 2 horas depois do horário atual.');
    if (enc < largada + (n.limiteH || c.limiteH) * H) erros.push('A cerimônia de encerramento precisa ser depois do tempo limite da caminhada.');
    const h = Number(n.largada.split(':')[0]);
    if (h < 4 || h > 10) erros.push('Para uma caminhada de 50 km, a largada deve ser entre 04:00 e 10:00.');
    if (erros.length) return erros;
    const mudou = ['inscAbre', 'inscFecha', 'dia', 'largada', 'encerramento', 'limiteH'].filter((k) => n[k] !== undefined && n[k] !== c[k]);
    Object.assign(c, n);
    if (mudou.length) {
      this.log(`Calendário atualizado: inscrições até ${fmtDataHora(c.inscFecha)}; largada ${fmtDataHora(tLargada(c))}.`, 'info');
      this.salvar(true);
      this.emit('config');
    }
    return [];
  }

  setConfig(path, v) {
    const ks = path.split('.');
    let o = this.c;
    for (const k of ks.slice(0, -1)) o = o[k];
    o[ks.at(-1)] = v;
    this.dirty = true;
    this.emit('config', path);
  }

  // ---------------------------------------------------------------- jogador (caminhante)
  get jog() { return this.d.jogador; }
}

export function novoJogador() {
  return {
    inscricao: null, nome: '', preparo: 0.22, fadiga: 0, bolhas: 0, treinos: [], ultimoTreino: 0,
    mochila: { agua: 2, isotonico: 1, frutas: 2, barras: 2, protetor: 1, bone: 1, curativos: 2, medicacao: 0, capa: 0 },
    caminhada: null, passaporte: {}, certificado: null,
  };
}
