// Modo Caminhante: o jogador treina antes do evento (preparo e cansaço), monta a mochila (água, alimento
// saudável, medicação), participa das cerimônias e caminha os 50 km em 3ª pessoa. Hidratação, energia e
// saúde mudam com o ritmo, o calor e o peso da mochila; as tendas de água, alimento e medicação e as
// paradas (carimbo no passaporte, descanso) ajudam. Se a saúde zerar (ou se desistir), o ônibus de apoio
// leva até a chegada. No fim: tempo, posição no ranking, certificado e ônibus de volta para Taubaté.
import * as THREE from 'three';
import { temperatura, vassouraEm } from './simulacao.js';
import { POSE } from './pessoas.js';
import { tLargada, tConcentracao, tEmbarque } from './estado.js';
import { horasDoDia, fmtTempo, fmtDataLonga } from './relogio.js';
import { drawLogo, COR } from './texturas.js';

const MIN = 60e3, H = 3600e3, D = 24 * H;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);

export const ITENS = {
  agua: { nome: 'Garrafa de água (500 ml)', peso: 0.55, max: 6, tecla: '1' },
  isotonico: { nome: 'Isotônico (500 ml)', peso: 0.55, max: 4, tecla: '2' },
  frutas: { nome: 'Fruta (banana, maçã)', peso: 0.18, max: 6, tecla: '3' },
  barras: { nome: 'Barra de cereal', peso: 0.04, max: 8, tecla: '4' },
  curativos: { nome: 'Curativo para bolhas', peso: 0.02, max: 6, tecla: '5' },
  medicacao: { nome: 'Medicação de uso contínuo', peso: 0.05, max: 3, tecla: '6' },
  protetor: { nome: 'Protetor solar', peso: 0.15, max: 1 },
  bone: { nome: 'Boné', peso: 0.1, max: 1 },
  capa: { nome: 'Capa de chuva', peso: 0.25, max: 1 },
};
export const RITMOS = {
  leve: { nome: 'Leve', v: 0.86, e: 0.8, h: 0.85, b: 0.7 },
  moderado: { nome: 'Moderado', v: 1, e: 1, h: 1, b: 1 },
  forte: { nome: 'Forte', v: 1.17, e: 1.38, h: 1.3, b: 2 },
};
export const TREINOS = { 5: { ganho: 0.05, fad: 0.18 }, 10: { ganho: 0.08, fad: 0.33 }, 20: { ganho: 0.115, fad: 0.56 } };
const HORA_REMEDIO = 12; // horário da medicação de uso contínuo no dia da caminhada

export class Jogador {
  constructor({ cena, dados, estado, est, visual, som, cer, avisar }) {
    Object.assign(this, { cena, rota: dados.rota, onibusRota: dados.onibus, estado, est, visual, som, cer });
    this.avisar = avisar || (() => {});
    this.L = dados.rota.L;
    this.paradas = dados.rota.paradas.filter((p) => p.tipo === 'parada');
    this.sim = null;
    this.input = { frente: false, tras: false, esq: false, dir: false, shift: false };
    this.auto = true;
    this.cam = { modo: 'atras', yaw: 0, pitch: 0, zoom: 1, pos: new THREE.Vector3(), alvo: new THREE.Vector3(), init: false };
    this.tmp = {};
    this.ph = 0;
    this.focus = new THREE.Vector3();
    this.setupInput();
  }

  get j() { return this.estado.jog; }
  get c() { return this.estado.c; }
  get cw() { return this.j.caminhada; }
  ativo() { return this.cena.mode === 'caminhante'; }
  // instante do passo em andamento (num salto de tempo, cada passo tem o seu); fora dos passos, o relógio
  agora() { return this.tPasso ?? this.estado.t; }

  // ---------------------------------------------------------------- antes do evento
  peso() { let p = 0; for (const [k, n] of Object.entries(this.j.mochila)) p += (ITENS[k]?.peso || 0) * n; return 3.2 + p; } // + roupa/tênis/mochila
  setItem(k, n) { this.j.mochila[k] = clamp(Math.round(n), 0, ITENS[k].max); this.estado.dirty = true; }

  // descanso entre treinos: o cansaço cai com os dias, bolhas cicatrizam, sem treinar o preparo cai devagar
  recuperar(t = this.estado.t) {
    const j = this.j;
    const t0 = j.ultimoT || t;
    const dias = Math.max(0, (t - t0) / D);
    if (dias <= 0) { j.ultimoT = t; return; }
    j.fadiga *= Math.exp(-0.55 * dias);
    j.cura = (j.cura || 0) + dias;
    while (j.bolhas > 0 && j.cura >= 3) { j.bolhas--; j.cura -= 3; }
    const ult = j.treinos.length ? j.treinos[j.treinos.length - 1].t : null;
    if (ult && (t - ult) / D > 10) j.preparo = Math.max(0.15, j.preparo - 0.0025 * dias);
    j.ultimoT = t;
  }

  podeTreinar(t = this.estado.t) {
    const c = this.c;
    if (this.cw) return 'Você já está no dia da caminhada.';
    if (t >= tConcentracao(c) - 2 * H) return 'Agora é hora de descansar: a caminhada é logo mais.';
    const ult = this.j.treinos.at(-1);
    if (ult && t - ult.t < 10 * H) return 'Descanse um pouco: o último treino foi há menos de 10 horas.';
    return null;
  }

  treinar(km) {
    const erro = this.podeTreinar();
    if (erro) return { erro };
    const j = this.j, tr = TREINOS[km];
    const t = this.estado.t;
    this.recuperar(t);
    const vel = 4.6 + 1.3 * j.preparo;
    const dur = (km / vel) * H;
    const ganho = tr.ganho * (1 - j.preparo) * (1 - 0.6 * j.fadiga);
    const antes = j.preparo;
    j.preparo = Math.min(0.98, j.preparo + ganho);
    j.fadiga = Math.min(1, j.fadiga + tr.fad);
    let bolha = false;
    if (j.fadiga > 0.72 && Math.random() < 0.45) { j.bolhas++; bolha = true; }
    j.treinos.push({ t, km, dur, ganho });
    this.estado.relogio.pular(t + dur);
    j.ultimoT = t + dur;
    this.estado.log(`Treino de ${km} km concluído em ${Math.round(dur / MIN)} min. Preparo ${Math.round(antes * 100)}% → ${Math.round(j.preparo * 100)}%.`, 'bom');
    this.estado.salvar(true);
    return { dur, ganho, bolha, preparo: j.preparo, fadiga: j.fadiga };
  }

  checklist() {
    const j = this.j, m = j.mochila;
    const usa = !!this.estado.jogadorInscricao()?.medicacao;
    return [
      { ok: !!this.estado.jogadorInscricao(), txt: 'Inscrição gratuita feita (só moradores de Taubaté)' },
      { ok: j.treinos.length >= 3 && j.preparo >= 0.5, txt: `Treinos de caminhada (${j.treinos.length} feitos, preparo ${Math.round(j.preparo * 100)}%)` },
      { ok: m.agua + m.isotonico >= 2, txt: 'Água na mochila (pelo menos 2 garrafas)' },
      { ok: m.frutas + m.barras >= 3, txt: 'Alimento saudável (frutas e barras)' },
      { ok: !usa || m.medicacao >= 1, txt: usa ? 'Medicação de uso contínuo na mochila' : 'Medicação: você não usa medicação contínua' },
      { ok: m.protetor > 0 && m.bone > 0, txt: 'Protetor solar e boné' },
      { ok: this.peso() <= 6.5, txt: `Mochila leve (${this.peso().toFixed(1).replace('.', ',')} kg com roupa e tênis)` },
    ];
  }

  // ---------------------------------------------------------------- dia da caminhada
  // cria o estado da caminhada do jogador (chamado na concentração, se inscrito)
  preparar() {
    const r = this.estado.jogadorInscricao();
    if (!r || this.cw) return;
    this.recuperar(this.estado.t);
    const j = this.j;
    const L0 = tLargada(this.c);
    j.caminhada = {
      estado: 'concentracao', s: 0, lat: 0.5, hid: 100, ene: Math.round(100 - 25 * j.fadiga), sau: Math.round(100 - 6 * j.bolhas),
      bolhas: j.bolhas, ritmo: 'moderado', tPartida: L0 + 45e3, tChegada: null, viaApoio: false, tendas: [], parar: null,
      ateT: 0, remedio: false, usaRemedio: !!r.medicacao, protetor: j.mochila.protetor > 0, bone: j.mochila.bone > 0,
      apoioT: 0, viagem: null, filaT: 0, km: 0, motivo: '', avisos: {},
    };
    j.passaporte = {};
    j.certificado = null;
    this.estado.log('Você chegou à concentração no Jardim Gurilândia. Boa caminhada!', 'info');
    this.estado.salvar(true);
  }

  // posição do jogador no mapa
  posicao(out = {}) {
    const w = this.cw;
    if (!w) return null;
    const ar = this.est.arenas.largada, ac = this.est.arenas.chegada;
    if (w.estado === 'concentracao') {
      const sl = this.visual.slotsLargada[540 % this.visual.slotsLargada.length];
      out.x = sl[0]; out.y = sl[1]; out.dx = ar.ux; out.dy = ar.uy;
    } else if (w.estado === 'chegou' || w.estado === 'fila') {
      const sl = this.visual.slotsChegada[3];
      out.x = sl[0]; out.y = sl[1]; out.dx = ac.ux; out.dy = ac.uy;
    } else if (w.estado === 'embarcado' || w.estado === 'casa') {
      const B = this.onibusRota;
      const f = w.estado === 'casa' ? 1 : clamp((this.estado.t - w.viagem.t0) / ((B.L / 13.9) * 1000), 0, 1);
      const p = B.ponto(Math.max(1, Math.min(B.L - 1, f * B.L)), 2, this.tmp);
      out.x = p.x; out.y = p.y; out.dx = p.dx; out.dy = p.dy;
    } else {
      const [a, b] = this.rota.faixa(w.s);
      const lat = w.estado === 'aguardando' ? a - 0.8 : a + (b - a) * w.lat;
      const p = this.rota.ponto(w.s, lat, this.tmp);
      const d = this.rota.direcao(w.s, 8, {});
      out.x = p.x; out.y = p.y; out.dx = d.dx; out.dy = d.dy;
      // da arena até a linha de largada (primeiros 45 s depois da partida)
      const since = (this.estado.t - w.tPartida) / 1000;
      if (since < 45 && w.estado === 'andando') {
        const sl = this.visual.slotsLargada[540 % this.visual.slotsLargada.length];
        const f = since <= 0 ? 0 : since / 45, e = f * f * (3 - 2 * f);
        out.x = sl[0] + (out.x - sl[0]) * e; out.y = sl[1] + (out.y - sl[1]) * e;
      }
    }
    out.z = this.cena.ground(out.x, out.y);
    return out;
  }

  // assistência automática: no modo espectador, em velocidades altas ou se o jogador ligar (tecla T)
  assistido() { return this.auto || !this.ativo() || this.estado.relogio.k >= 600; }

  usar(k, silencioso = false) {
    const w = this.cw, m = this.j.mochila;
    if (!w || !['andando', 'descanso', 'tenda', 'concentracao', 'aguardando'].includes(w.estado)) return false;
    if (!(m[k] > 0)) { if (!silencioso) this.avisar(`Sem ${ITENS[k].nome.toLowerCase()} na mochila.`, 'aviso'); return false; }
    let txt = '';
    if (k === 'agua') { w.hid = Math.min(100, w.hid + 22); txt = 'Você bebeu água (+22 hidratação).'; }
    else if (k === 'isotonico') { w.hid = Math.min(100, w.hid + 16); w.ene = Math.min(100, w.ene + 8); txt = 'Isotônico: +16 hidratação, +8 energia.'; }
    else if (k === 'frutas') { w.ene = Math.min(100, w.ene + 16); w.hid = Math.min(100, w.hid + 3); txt = 'Fruta: +16 energia.'; }
    else if (k === 'barras') { w.ene = Math.min(100, w.ene + 22); txt = 'Barra de cereal: +22 energia.'; }
    else if (k === 'curativos') {
      if (w.bolhas <= 0) { if (!silencioso) this.avisar('Você não tem bolhas agora.', 'info'); return false; }
      w.bolhas--; txt = 'Curativo na bolha: o pé agradece.';
    } else if (k === 'medicacao') {
      if (!w.usaRemedio) { if (!silencioso) this.avisar('Você não usa medicação contínua: não tome remédios sem necessidade.', 'aviso'); return false; }
      if (w.remedio) { if (!silencioso) this.avisar('Você já tomou a medicação de hoje.', 'info'); return false; }
      w.remedio = true; txt = 'Medicação tomada no horário.';
    } else return false;
    m[k]--;
    this.som?.plim(k === 'medicacao' ? 660 : 880);
    if (!silencioso || k === 'medicacao') this.avisar(txt, 'bom');
    this.estado.dirty = true;
    return true;
  }

  // para na próxima tenda (qualquer tipo, ou o tipo pedido) até 400 m à frente
  pararNaTenda(kind = null) {
    const w = this.cw;
    if (!w || w.estado !== 'andando') return false;
    let best = null;
    for (const it of this.est.tendas.items) {
      if (it.s < w.s + 2 || it.s > w.s + 400) continue;
      if (kind != null && it.kind !== kind) continue;
      if (w.tendas.includes(it.id)) continue;
      if (!best || it.s < best.s) best = it;
    }
    if (!best) { if (kind == null) this.avisar('Nenhuma tenda nos próximos 400 m.', 'info'); return false; }
    w.parar = { id: best.id, s: best.s, kind: best.kind };
    if (kind == null || this.ativo()) this.avisar(`Parando na tenda de ${['água', 'alimento saudável', 'medicação'][best.kind]} em ${Math.round(best.s - w.s)} m.`, 'info');
    return true;
  }

  usarTenda(kind) {
    const w = this.cw, m = this.j.mochila;
    if (kind === 0) {
      w.hid = Math.min(100, w.hid + 35);
      const enche = Math.max(0, 2 - m.agua);
      m.agua += enche;
      this.avisar(`Tenda de água: +35 hidratação${enche ? `, ${enche} garrafa(s) reabastecida(s)` : ''}.`, 'bom');
    } else if (kind === 1) {
      w.ene = Math.min(100, w.ene + 30);
      if (m.frutas < 3) m.frutas++;
      this.avisar('Tenda de alimento saudável: +30 energia e uma fruta para a mochila.', 'bom');
    } else {
      w.sau = Math.min(100, w.sau + 25);
      const tinha = w.bolhas;
      w.bolhas = Math.max(0, w.bolhas - 1);
      if (m.curativos < 3) m.curativos++;
      let extra = tinha > w.bolhas ? ', bolha tratada' : '';
      if (w.usaRemedio && !w.remedio && horasDoDia(this.agora()) >= HORA_REMEDIO - 1) { w.remedio = true; extra += ', medicação tomada'; }
      this.avisar(`Tenda de medicação: +25 saúde${extra}.`, 'bom');
    }
    this.som?.plim(990);
  }

  descansar() {
    const w = this.cw;
    if (!w || w.estado !== 'andando') return false;
    const pa = this.paradas.find((p) => w.s >= p.s - 30 && w.s <= p.s + 250);
    if (!pa) { this.avisar('Descanse nas paradas oficiais (tem sombra, banheiro e apoio).', 'info'); return false; }
    w.estado = 'descanso';
    w.ateT = this.agora() + 10 * MIN;
    this.avisar(`Descanso de 10 min na parada ${pa.nome}.`, 'info');
    return true;
  }

  desistir() {
    const w = this.cw;
    if (!w || !['andando', 'descanso', 'tenda'].includes(w.estado)) return false;
    this.paraApoio('Você decidiu parar. O ônibus de apoio está a caminho.');
    return true;
  }

  paraApoio(txt) {
    const w = this.cw;
    w.estado = 'aguardando';
    w.apoioT = this.agora() + (4 + Math.random() * 9) * MIN;
    w.motivo = txt;
    this.avisar(txt, 'aviso');
    this.estado.log(`Caminhante (você) aguardando o ônibus de apoio no km ${(w.s / 1000).toFixed(1).replace('.', ',')}.`, 'aviso', this.agora());
  }

  embarcar(tFila = this.agora()) {
    const w = this.cw;
    if (!w || w.estado !== 'chegou') return false;
    w.estado = 'fila';
    w.filaT = Math.max(tFila, (w.tChegada || 0) + 10 * MIN);
    this.avisar('Você entrou na fila do ônibus de volta para Taubaté.', 'info');
    return true;
  }

  // ---------------------------------------------------------------- passo (tempo do jogo)
  update(dtReal, dtGame) {
    const e = this.estado, t = e.t;
    const c = this.c;
    if (!this.cw && e.jogadorInscricao() && t >= tConcentracao(c) && t < tLargada(c) + 3 * H) this.preparar();
    const w = this.cw;
    if (!w) { this.visual.jogador = null; return; }
    // controle lateral em tempo real
    const lado = (this.input.dir ? 1 : 0) - (this.input.esq ? 1 : 0);
    if (lado && this.ativo()) w.lat = clamp(w.lat + lado * dtReal * 0.6, 0, 1);
    // passos de até 5 s de jogo
    let rest = dtGame;
    let g = 0;
    const passoMax = Math.max(5000, dtGame / 600); // saltos longos de tempo: passos maiores
    while (rest > 0 && g++ < 800) {
      const dt = Math.min(rest, passoMax);
      this.tPasso = t - rest + dt;
      this.passo(this.tPasso, dt);
      rest -= dt;
    }
    this.tPasso = null;
    this.atualizarVisual(dtReal);
  }

  passo(t, dtMs) {
    const w = this.cw, c = this.c, j = this.j;
    const dt = dtMs / 1000;
    const L = this.L;
    const sim = this.sim;
    switch (w.estado) {
      case 'concentracao':
        if (t >= w.tPartida) { w.estado = 'andando'; w.s = 0; this.avisar('Largada! Você passou pelo pórtico. Boa caminhada!', 'bom'); }
        return;
      case 'tenda':
        if (t >= w.ateT) { this.usarTenda(w.parar.kind); w.tendas.push(w.parar.id); w.parar = null; w.estado = 'andando'; }
        return;
      case 'descanso':
        w.sau = Math.min(100, w.sau + (0.6 * dt) / 60);
        w.ene = Math.min(100, w.ene + (0.4 * dt) / 60);
        if (t >= w.ateT) { w.estado = 'andando'; this.avisar('Fim do descanso. Bora!', 'info'); }
        this.vassoura(t);
        return;
      case 'aguardando':
        if (t >= w.apoioT) { w.estado = 'apoio'; this.avisar('O ônibus de apoio chegou. Você vai até a chegada com a equipe de saúde.', 'info'); }
        return;
      case 'apoio': {
        const vv = w.vassoura ? vassouraEm(c, L, t) : null;
        w.s = vv?.ativo ? Math.max(w.s, vv.s) : Math.min(L, w.s + 12 * dt);
        if (w.s >= L || (vv && !vv.ativo)) this.chegar(t, true);
        return;
      }
      case 'chegou':
        // depois da cerimônia (ou 90 min após chegar, se ela já passou), entra na fila do ônibus
        // automático: quem chegou antes da cerimônia embarca no momento do embarque; quem chegou depois, 20 min após chegar
        { const tAuto = Math.max(w.tChegada + 20 * MIN, tEmbarque(c)); if (t >= tAuto) this.embarcar(tAuto); }
        return;
      case 'fila': {
        if (!sim?.pronta) return;
        const v = sim.viagens.find((x) => x.t0 >= w.filaT);
        // sem ninguém na fila a simulação não despacha ônibus: um ônibus extra leva o jogador
        const extra = !v && t > w.filaT + (c.logistica.voltaIntervalo + 5) * MIN;
        if ((v && t >= v.t0) || extra) {
          w.viagem = v ? { t0: v.t0, bus: v.bus } : { t0: t, bus: -1 };
          w.estado = 'embarcado';
          this.avisar('Você embarcou no ônibus de volta para Taubaté.', 'bom');
        }
        return;
      }
      case 'embarcado': {
        const viagem = (this.onibusRota.L / 13.9) * 1000;
        if (t >= w.viagem.t0 + viagem) {
          w.estado = 'casa';
          this.avisar('Você chegou em casa, em Taubaté. Que dia!', 'bom');
          this.estado.log('O ônibus de volta deixou você em Taubaté. Caminhada concluída!', 'bom', t);
        }
        return;
      }
      case 'andando': break;
      default: return;
    }
    // ------- andando
    const h = horasDoDia(t);
    const T = temperatura(h);
    const sol = h > 9 && h < 16.5;
    const rt = RITMOS[w.ritmo] || RITMOS.moderado;
    const shift = this.input.shift && this.ativo();
    const andar = this.ativo() ? (this.input.frente || this.autoAndar) && !this.input.tras : true;
    if (!andar) { this.regenerar(dt, T, sol, false, t); this.vassoura(t); return; }
    const p = j.preparo;
    const fad = 1 - 0.22 * Math.pow(w.s / L, 1.5) * (1.2 - p);
    const calor = 1 - 0.012 * Math.max(0, T - 25);
    const peso = this.peso();
    const pesoF = 1 - 0.025 * Math.max(0, peso - 3.5);
    const fila = w.s < 1500 ? 0.62 + 0.38 * (w.s / 1500) : 1;
    let v = (5.0 * (0.85 + 0.35 * p)) / 3.6 * rt.v * (shift ? 1.15 : 1) * fad * calor * pesoF * fila * (1 - 0.03 * w.bolhas);
    if (w.ene < 15) v *= 0.8;
    if (w.hid < 15) v *= 0.85;
    let ds = v * dt;
    if (w.parar && w.s + ds >= w.parar.s) { ds = Math.max(0, w.parar.s - w.s); w.estado = 'tenda'; w.ateT = t + 45e3; }
    const s0 = w.s;
    w.s = Math.min(L, w.s + ds);
    w.km += ds / 1000;
    // gastos
    w.ene -= (ds / 1000) * 4.2 * rt.e * (shift ? 1.25 : 1) * (1.2 - 0.4 * p) * (1 + 0.04 * Math.max(0, peso - 3.5));
    w.hid -= ((9 + 1.1 * Math.max(0, T - 22)) / 3600) * dt * rt.h * (shift ? 1.2 : 1) * (sol && !w.bone ? 1.12 : 1);
    // bolhas
    if (Math.random() < (ds / 1000) * 0.016 * rt.b * (shift ? 1.5 : 1) * (1.3 - p) * (1 + j.fadiga)) {
      w.bolhas++;
      this.avisar('Bolha no pé! Use um curativo (tecla 5) ou passe numa tenda de medicação.', 'aviso');
    }
    this.regenerar(dt, T, sol, true, t);
    // carimbos do passaporte
    for (const pa of this.paradas) {
      if (s0 < pa.s && w.s >= pa.s && !this.j.passaporte[pa.id]) {
        this.j.passaporte[pa.id] = t;
        this.som?.plim(1175);
        this.avisar(`Carimbo no passaporte: ${pa.nome} (km ${(pa.s / 1000).toFixed(1).replace('.', ',')}). Tecla R para descansar.`, 'bom');
        this.estado.log(`Você passou pela parada ${pa.nome}.`, 'info', t);
      }
    }
    if (w.s >= L) { this.chegar(t, false); return; }
    // assistência automática
    if (this.assistido()) this.assistente(t, h);
    if (w.sau <= 0) { w.sau = 0; this.paraApoio('Você passou mal. A equipe de saúde chamou o ônibus de apoio.'); return; }
    this.vassoura(t);
  }

  regenerar(dt, T, sol, andando, t = this.estado.t) {
    const w = this.cw;
    const min = dt / 60;
    let d = 0;
    if (w.hid < 25) d -= ((25 - w.hid) / 25) * 0.9;
    if (w.ene < 20) d -= ((20 - w.ene) / 20) * 0.7;
    if (T > 29 && sol && !w.protetor && !w.bone) d -= 0.12;
    d -= 0.03 * w.bolhas;
    const h = horasDoDia(t);
    if (w.usaRemedio && !w.remedio && h > HORA_REMEDIO + 0.5) d -= 0.5;
    if (w.hid > 50 && w.ene > 40) d += andando ? 0.08 : 0.25;
    w.sau = clamp(w.sau + d * min, 0, 100);
    w.hid = clamp(w.hid, 0, 100);
    w.ene = clamp(w.ene, 0, 100);
    // lembretes
    const av = w.avisos;
    if (w.usaRemedio && !w.remedio && h >= HORA_REMEDIO - 0.2 && !av.remedio) { av.remedio = 1; this.avisar('Hora da medicação de uso contínuo (tecla 6).', 'aviso'); }
    if (w.hid < 30 && !av.hid) { av.hid = 1; this.avisar('Hidratação baixa: beba água (tecla 1) ou pare numa tenda de água (E).', 'aviso'); }
    if (w.hid > 55) av.hid = 0;
    if (w.ene < 25 && !av.ene) { av.ene = 1; this.avisar('Energia baixa: coma uma fruta ou barra (3 ou 4).', 'aviso'); }
    if (w.ene > 55) av.ene = 0;
    if (w.sau < 35 && !av.sau) { av.sau = 1; this.avisar('Saúde baixa! Procure uma tenda de medicação ou descanse numa parada.', 'critico'); }
    if (w.sau > 60) av.sau = 0;
  }

  assistente(t, h) {
    const w = this.cw, m = this.j.mochila;
    if (w.usaRemedio && !w.remedio && h >= HORA_REMEDIO) this.usar('medicacao', true);
    if (w.hid < 42) { if (!this.usar('agua', true) && !this.usar('isotonico', true) && !w.parar) this.pararNaTenda(0); }
    if (w.ene < 42) { if (!this.usar('barras', true) && !this.usar('frutas', true) && !w.parar) this.pararNaTenda(1); }
    if (w.bolhas > 0) this.usar('curativos', true);
    if ((w.sau < 55 || (w.bolhas > 1 && !m.curativos)) && !w.parar) this.pararNaTenda(2);
    if (w.sau < 45 && w.estado === 'andando') {
      const pa = this.paradas.find((p) => w.s >= p.s && w.s <= p.s + 200);
      if (pa && !w.avisos['desc' + pa.id]) { w.avisos['desc' + pa.id] = 1; this.descansar(); }
    }
    w.ritmo = w.sau < 40 || w.ene < 25 ? 'leve' : w.ritmo === 'leve' && w.sau > 70 && w.ene > 50 ? 'moderado' : w.ritmo;
  }

  vassoura(t) {
    const w = this.cw;
    const vv = vassouraEm(this.c, this.L, t);
    if (vv.ativo && w.s < vv.s - 30 && ['andando', 'descanso', 'tenda'].includes(w.estado)) {
      w.estado = 'apoio';
      w.vassoura = true;
      this.avisar('O ônibus vassoura alcançou você (tempo limite). Você segue de ônibus até a chegada.', 'aviso');
    }
  }

  chegar(t, viaApoio) {
    const w = this.cw;
    w.estado = 'chegou';
    w.s = this.L;
    w.tChegada = t;
    w.viaApoio = viaApoio;
    const r = this.estado.jogadorInscricao();
    if (!viaApoio) {
      w.tempo = t - w.tPartida;
      const res = this.sim?.pronta ? this.sim.resultados(this.resultado()) : [this.resultado()];
      const pos = res.find((x) => x.jogador)?.pos ?? 1;
      this.j.certificado = { nome: this.j.nome || r?.nome, peito: r?.peito, tempo: w.tempo, data: this.c.dia, pos, total: res.length,
        carimbos: Object.keys(this.j.passaporte).length, carimbosIds: Object.keys(this.j.passaporte), edicao: this.estado.d.edicao || 1 };
      this.som?.buzina(0.7);
      this.avisar(`Você completou os 50 km em ${fmtTempo(w.tempo)}! Posição provisória: ${pos}º.`, 'bom');
      this.estado.log(`Você cruzou a chegada no Center Vale em ${fmtTempo(w.tempo)} (${pos}º até agora).`, 'bom', t);
    } else {
      this.avisar('Você chegou ao Center Vale de ônibus de apoio. Hidrate-se e aproveite a cerimônia!', 'info');
      this.estado.log('Você chegou à área de chegada de ônibus de apoio.', 'info', t);
    }
    this.estado.salvar(true);
  }

  resultado() {
    const w = this.cw;
    if (!w || w.viaApoio || w.tempo == null) return null;
    const r = this.estado.jogadorInscricao();
    return { jogador: true, nome: `${this.j.nome || r?.nome || 'Você'} (você)`, peito: r?.peito, idade: r?.idade, bairro: r?.bairro, tempo: w.tempo, chegada: w.tChegada };
  }

  // ---------------------------------------------------------------- visual e câmera
  atualizarVisual(dtReal) {
    const w = this.cw;
    const p = this.posicao(this.tmp2 ||= {});
    const k = this.estado.relogio.k;
    const andando = w.estado === 'andando';
    if (andando) this.ph += dtReal * (k > 0 ? Math.min(k, 1.6) : 0) * 7.2;
    else this.ph += dtReal * 3;
    let pose = POSE.parado;
    const tipo = this.cer.qual(this.estado.t);
    if (andando) pose = POSE.andar;
    else if (w.estado === 'descanso' || w.estado === 'aguardando') pose = POSE.sentar;
    else if (w.estado === 'tenda') pose = w.parar?.kind === 0 ? POSE.beber : POSE.parado;
    else if (tipo) pose = this.cer.poseCrowd(this.estado.t);
    const visivel = !['apoio', 'embarcado', 'casa'].includes(w.estado) && !(this.ativo() && this.cam.modo === 'primeira');
    let ang = Math.atan2(p.dy, p.dx);
    if (w.estado === 'aguardando' || w.estado === 'descanso') ang -= Math.PI / 2;
    this.visual.jogador = { x: p.x, y: p.y, z: p.z, ang, ph: this.ph, amp: andando ? 0.6 : 0.4, pose, visivel };
    // ônibus de apoio levando o jogador
    if (w.estado === 'apoio' && !w.vassoura) {
      const wd = this.rota.largura(w.s);
      const b = this.rota.ponto(w.s, -(wd / 2 - 1.8), {});
      this.visual.extraOnibus = [{ kind: 'apoio', x: b.x, y: b.y, ang: Math.atan2(b.dy, b.dx) }];
    } else if (w.estado === 'aguardando' && w.apoioT - this.estado.t < 2 * MIN) {
      const wd = this.rota.largura(w.s);
      const b = this.rota.ponto(Math.max(5, w.s - 14), -(wd / 2 - 1.8), {});
      this.visual.extraOnibus = [{ kind: 'apoio', x: b.x, y: b.y, ang: Math.atan2(b.dy, b.dx) }];
    } else if (w.estado === 'embarcado' && w.viagem?.bus === -1) {
      this.visual.extraOnibus = [{ kind: 'volta', x: p.x, y: p.y, ang: Math.atan2(p.dy, p.dx) }];
    } else this.visual.extraOnibus = null;
    this.focus.set(p.x, p.z + 1.5, -p.y);
    this.cena.focusPoint = this.focus;
    if (this.ativo()) this.camera(dtReal, p);
  }

  entrar() {
    if (!this.cw) return false;
    this.cena.anim = null;
    this.cena.setMode('caminhante');
    this.cam.init = false;
    return true;
  }

  sair() { if (this.ativo()) { const p = this.posicao({}); this.cena.lookAt(p.x, p.y, { dist: 120, el: 30, az: 200, dur: 1.2 }); } }

  ciclarCamera() {
    const m = ['atras', 'longe', 'lado', 'primeira', 'aerea'];
    this.cam.modo = m[(m.indexOf(this.cam.modo) + 1) % m.length];
    this.cam.yaw = 0; this.cam.pitch = 0;
    return this.cam.modo;
  }

  camera(dtReal, p) {
    const cam = this.cena.camera, C = this.cam;
    const head = new THREE.Vector3(p.x, p.z + 1.55, -p.y);
    const fwd = new THREE.Vector3(p.dx, 0, -p.dy).normalize();
    const cfg = { atras: [6.5, 2.3, 0], longe: [22, 9, 0], lado: [9, 2.2, Math.PI / 2], primeira: [0, 0.1, 0], aerea: [70, 55, 0] }[C.modo];
    const [dist0, alt, yaw0] = cfg;
    const dist = dist0 * C.zoom;
    const yaw = yaw0 + C.yaw;
    const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    let pos, tgt;
    if (C.modo === 'primeira') {
      const look = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), C.yaw);
      pos = head.clone().addScaledVector(fwd, 0.15);
      tgt = pos.clone().addScaledVector(look, 10);
      tgt.y += Math.tan(C.pitch) * 10;
    } else {
      pos = head.clone().addScaledVector(dir, -dist);
      pos.y += alt + Math.sin(C.pitch) * dist;
      tgt = head.clone().addScaledVector(fwd, C.modo === 'aerea' ? 0 : 3);
    }
    const g = this.cena.ground(pos.x, -pos.z);
    pos.y = Math.max(pos.y, g + 0.6);
    if (!C.init) { C.pos.copy(pos); C.alvo.copy(tgt); C.init = true; }
    const k = 1 - Math.exp(-dtReal * (C.modo === 'primeira' ? 14 : 5));
    // se o alvo pulou muito (ex.: entrou no ônibus), corta direto
    if (C.pos.distanceTo(pos) > 400) { C.pos.copy(pos); C.alvo.copy(tgt); }
    C.pos.lerp(pos, k);
    C.alvo.lerp(tgt, Math.min(1, k * 1.6));
    cam.position.copy(C.pos);
    cam.lookAt(C.alvo);
    this.cena.orbit.target.copy(C.alvo);
  }

  // ---------------------------------------------------------------- teclado e mouse
  setupInput() {
    const map = { KeyW: 'frente', ArrowUp: 'frente', KeyS: 'tras', ArrowDown: 'tras', KeyA: 'esq', ArrowLeft: 'esq', KeyD: 'dir', ArrowRight: 'dir', ShiftLeft: 'shift', ShiftRight: 'shift' };
    this.autoAndar = true;
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.target instanceof Element && e.target.closest('.modal-fundo')) return;
      if (!this.ativo()) return;
      if (map[e.code]) { this.input[map[e.code]] = true; if (e.code.startsWith('Arrow')) e.preventDefault(); }
      if (e.repeat) return;
      const w = this.cw;
      switch (e.code) {
        case 'Space': this.autoAndar = !this.autoAndar; this.avisar(this.autoAndar ? 'Andando (automático).' : 'Parado. Segure W para andar.', 'info'); e.preventDefault(); break;
        case 'KeyE': this.pararNaTenda(); break;
        case 'KeyR': this.descansar(); break;
        case 'KeyC': if (w) { const r = ['leve', 'moderado', 'forte']; w.ritmo = r[(r.indexOf(w.ritmo) + 1) % 3]; this.avisar(`Ritmo ${RITMOS[w.ritmo].nome.toLowerCase()}.`, 'info'); } break;
        case 'KeyV': this.avisar(`Câmera: ${{ atras: 'atrás', longe: 'afastada', lado: 'lateral', primeira: 'primeira pessoa', aerea: 'aérea' }[this.ciclarCamera()]}.`, 'info'); break;
        case 'KeyT': this.auto = !this.auto; this.avisar(this.auto ? 'Assistente ligado: bebe, come e para nas tendas sozinho quando precisar.' : 'Assistente desligado: agora é com você!', 'info'); break;
        case 'KeyG': this.onDesistir?.(); break;
        case 'Digit1': this.usar('agua'); break;
        case 'Digit2': this.usar('isotonico'); break;
        case 'Digit3': this.usar('frutas'); break;
        case 'Digit4': this.usar('barras'); break;
        case 'Digit5': this.usar('curativos'); break;
        case 'Digit6': this.usar('medicacao'); break;
        default: break;
      }
    });
    window.addEventListener('keyup', (e) => { if (map[e.code]) this.input[map[e.code]] = false; });
    window.addEventListener('blur', () => { for (const k of Object.keys(this.input)) this.input[k] = false; });
    const el = this.cena.renderer.domElement;
    let drag = null;
    el.addEventListener('pointerdown', (e) => { if (this.ativo()) { drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); } });
    el.addEventListener('pointermove', (e) => {
      if (!drag || !this.ativo()) return;
      this.cam.yaw -= (e.clientX - drag.x) * 0.006;
      this.cam.pitch = clamp(this.cam.pitch - (e.clientY - drag.y) * 0.004, -0.5, 1.1);
      drag = { x: e.clientX, y: e.clientY };
    });
    el.addEventListener('pointerup', () => { drag = null; });
    el.addEventListener('wheel', (e) => { if (this.ativo()) { this.cam.zoom = clamp(this.cam.zoom * Math.exp(e.deltaY * 0.001), 0.4, 4); } }, { passive: true });
  }

  // ---------------------------------------------------------------- HUD
  hud() {
    const w = this.cw;
    if (!w) return null;
    const t = this.estado.t;
    const T = temperatura(horasDoDia(t));
    const prox = [0, 1, 2].map((k) => { const s = this.est.tendas.proxima(k, w.s + 1, 1); return s != null ? s - w.s : null; });
    const pa = this.paradas.find((p) => p.s > w.s);
    let vel = 0;
    if (w.estado === 'andando') {
      const p = this.j.preparo, rt = RITMOS[w.ritmo];
      vel = 5.0 * (0.85 + 0.35 * p) * rt.v * (1 - 0.22 * Math.pow(w.s / this.L, 1.5) * (1.2 - p)) * (1 - 0.012 * Math.max(0, T - 25));
    }
    return {
      estado: w.estado, s: w.s, L: this.L, hid: w.hid, ene: w.ene, sau: w.sau, bolhas: w.bolhas, ritmo: w.ritmo, T, vel,
      tempo: w.estado === 'concentracao' ? null : (w.tChegada ?? t) - w.tPartida, tPartida: w.tPartida, prox, parada: pa,
      carimbos: this.paradas.map((p) => ({ id: p.id, nome: p.nome, s: p.s, t: this.j.passaporte[p.id] })), mochila: this.j.mochila,
      auto: this.assistido(), autoUser: this.auto, andar: this.autoAndar, usaRemedio: w.usaRemedio, remedio: w.remedio, cam: this.cam.modo,
      parar: w.parar, tChegada: w.tChegada, viaApoio: w.viaApoio, cert: this.j.certificado, motivo: w.motivo,
      vassoura: this.sim?.vassoura?.ativo ? this.sim.vassoura.s : null,
    };
  }
}

// ------------------------------------------------------------------ certificado (PNG)
export function desenharCertificado(cert, paradas) {
  const W = 1600, Hh = 1130;
  const c = document.createElement('canvas');
  c.width = W; c.height = Hh;
  const g = c.getContext('2d');
  g.fillStyle = '#fbf8f1';
  g.fillRect(0, 0, W, Hh);
  g.strokeStyle = COR.teal; g.lineWidth = 18; g.strokeRect(36, 36, W - 72, Hh - 72);
  g.strokeStyle = COR.laranja; g.lineWidth = 4; g.strokeRect(62, 62, W - 124, Hh - 124);
  drawLogo(g, W / 2, 190, 90);
  g.textAlign = 'center';
  g.fillStyle = '#16323a';
  g.font = '800 64px system-ui, sans-serif';
  g.fillText('CAMINHADA CENTER VALE', W / 2, 345);
  g.font = '600 30px system-ui, sans-serif';
  g.fillStyle = '#4b5e66';
  g.fillText('Jardim Gurilândia (Taubaté) → Center Vale Shopping (São José dos Campos) · 50 km', W / 2, 395);
  g.font = 'italic 600 36px Georgia, serif';
  g.fillStyle = '#16323a';
  g.fillText('Certificado de conclusão', W / 2, 480);
  g.font = '800 82px Georgia, serif';
  g.fillStyle = COR.teal;
  g.fillText(cert.nome || 'Caminhante', W / 2, 590);
  g.font = '500 34px system-ui, sans-serif';
  g.fillStyle = '#2b3d44';
  const larg = W - 280;
  g.fillText(`completou a pé a caminhada de ${fmtDataLonga(cert.data)}`, W / 2, 655, larg);
  g.fillText(`em ${fmtTempo(cert.tempo)} · número de peito ${String(cert.peito ?? 0).padStart(4, '0')}`, W / 2, 703, larg);
  g.fillText(`${cert.pos}º lugar entre ${cert.total} caminhantes que chegaram a pé${cert.final ? '' : ' (parcial)'}`, W / 2, 751, larg);
  // carimbos
  const n = paradas.length;
  paradas.forEach((p, i) => {
    const x = W / 2 + (i - (n - 1) / 2) * 200, y = 880;
    g.save();
    g.translate(x, y); g.rotate(((i % 2 ? 1 : -1) * 8 * Math.PI) / 180);
    g.strokeStyle = cert.carimbosIds?.includes(p.id) ?? true ? COR.laranja : '#c9c2b5';
    g.lineWidth = 6;
    g.beginPath(); g.arc(0, 0, 70, 0, Math.PI * 2); g.stroke();
    g.fillStyle = g.strokeStyle;
    g.font = '800 20px system-ui, sans-serif';
    const words = p.nome.split(' ');
    const lines = words.length > 2 ? [words.slice(0, 2).join(' '), words.slice(2).join(' ')] : [p.nome];
    lines.forEach((l, k) => g.fillText(l.toUpperCase(), 0, 6 + (k - (lines.length - 1) / 2) * 24, 120));
    g.restore();
  });
  g.font = '500 22px system-ui, sans-serif';
  g.fillStyle = '#7a8a90';
  g.fillText('Certificado fictício gerado pelo jogo de simulação "Caminhada Center Vale". Sem vínculo com as empresas e locais citados.', W / 2, Hh - 100);
  return c;
}
