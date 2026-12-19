// Caminhada Center Vale — jogo 3D de simulação. Liga o mundo (rota real, prédios, relevo, céu), o estado
// do evento (calendário, inscrições, logística), a simulação do dia da caminhada, as cerimônias, o
// caminhante e a interface (Painel do Dono, HUD, telas). Tudo salvo no navegador.
import './caminhada.css';
import { carregarDados } from './dados.js';
import { Cena } from './cena.js';
import { resolveQuality } from '../core/quality.js';
import { Estruturas } from './estruturas.js';
import { Multidao } from './pessoas.js';
import { Estado, tLargada, tConcentracao, tEncerramento, tFimEncerramento, tLimite, tVolta } from './estado.js';
import { Simulacao } from './simulacao.js';
import { Visual } from './visual.js';
import { Cerimonias, Som } from './cerimonias.js';
import { Jogador } from './jogador.js';
import { horasDoDia, diaDoAno, fmtTempo, fmtDataHora, fmtDur } from './relogio.js';
import { h, Avisos, confirmar } from './ui/base.js';
import { lerLocal, gravarLocal } from './armazem.js';
import { Painel } from './ui/painel.js';
import { Hud } from './ui/hud.js';
import { telaAbertura, menuCaminhante, telaCertificado, telaAjuda } from './ui/telas.js';

const MIN = 60e3, H = 3600e3, D = 24 * H;
const $ = (id) => document.getElementById(id);
const loading = $('loading');
const progress = (f, text) => { loading.querySelector('.bar i').style.width = `${Math.round(f * 100)}%`; if (text) loading.querySelector('p').textContent = text; };
const DEG = 180 / Math.PI;

async function main() {
  const params = new URLSearchParams(location.search);
  let quality = resolveQuality(params.get('q') || lerLocal('caminhadaCV.q') || 'auto');
  progress(0.02, 'Carregando a rota…');
  const dados = await carregarDados();
  const cena = new Cena($('view3d'), { dados, quality });
  await cena.init((f) => progress(0.05 + f * 0.6, 'Preparando a cena…'));
  const estado = new Estado(dados.rj.bairros_taubate);
  const est = new Estruturas(cena, dados);
  const lg0 = estado.c.logistica;
  est.tendas.setCounts({ agua: lg0.agua, alimento: lg0.alimento, medicacao: lg0.medicacao });
  const mult = new Multidao(cena.scene);
  mult.setQuality(quality);
  const som = new Som();
  const cer = new Cerimonias({ cena, dados, estado, est, som });
  const visual = new Visual({ cena, dados, estado, sim: { pronta: false }, est, mult, cerimonias: cer });
  const ui = $('ui');
  const avisos = new Avisos(ui);
  const avisar = (txt, tipo = 'info') => avisos.mostrar(txt, tipo);
  const jogador = new Jogador({ cena, dados, estado, est, visual, som, cer, avisar });
  cer.extraResultado = () => jogador.resultado();

  // ---------------------------------------------------------------- simulação do dia
  let sim = null;
  const chegadaJogador = () => { const w = jogador.cw; return w?.tChegada != null ? (w.viaApoio ? 'apoio' : 'aPe') : null; };
  const ligarSim = (s) => { sim = s; if (s) s.extraChegada = chegadaJogador; visual.sim = s || { pronta: false }; cer.sim = s; jogador.sim = s; };
  const criarSim = (silencioso = true) => {
    const s = new Simulacao(estado, dados).preparar();
    s.silencioAte = silencioso ? estado.t : 0;
    ligarSim(s);
    visual.slotCheg = null;
    return s;
  };

  // ---------------------------------------------------------------- app (ações usadas pela interface)
  const app = {
    estado, dados, cena, est, cer, jogador, som, avisar,
    getSim: () => sim,
    resultadoJogador: () => jogador.resultado(),
    setVel(id) {
      const w = jogador.cw;
      if (w && ['andando', 'descanso', 'tenda'].includes(w.estado) && (id === 'hora' || id === 'dia')) {
        id = '10min';
        avisar('Durante a sua caminhada o tempo vai no máximo a 10 min/s.', 'info');
      }
      estado.relogio.setVel(id);
      som.unlock();
    },
    pular(tm) {
      const t = estado.t;
      if (!(tm > t)) return;
      estado.relogio.pular(tm);
      estado.sincronizar(tm);
      avisar(`Relógio do jogo: ${fmtDataHora(tm)} (+${fmtDur(tm - t)}).`, 'info');
      const tipo = cer.qual(tm);
      if (tipo) {
        if (estado.relogio.k > 60) estado.relogio.setVel('min');
        if (cena.mode !== 'caminhante') setTimeout(() => app.assistirCerimonia(tipo), 400);
      }
    },
    camera(v) {
      const R = dados.rota;
      const ar = dados.rj.arenas;
      if (v === 'rota') {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < R.n; i++) { x0 = Math.min(x0, R.x[i]); x1 = Math.max(x1, R.x[i]); y0 = Math.min(y0, R.y[i]); y1 = Math.max(y1, R.y[i]); }
        cena.lookAt((x0 + x1) / 2, (y0 + y1) / 2 - 2500, { dist: 46000, el: 62, az: 180 });
        return;
      }
      if (v === 'largada' || v === 'chegada') {
        const a = v === 'largada' ? ar.largada : ar.chegada;
        cena.lookAt(a.x, a.y, { dist: 150, el: 24, az: Math.atan2(-a.ux, -a.uy) * DEG });
        return;
      }
      const p = R.paradas.find((q) => q.id === v);
      if (p) { const d = R.direcao(p.s, 30, {}); cena.lookAt(p.x, p.y, { dist: 420, el: 33, az: Math.atan2(d.dy, -d.dx) * DEG + 180 }); }
    },
    cameraKm(s) {
      const R = dados.rota;
      const p = R.ponto(s, 0, {});
      const d = R.direcao(s, 40, {});
      cena.lookAt(p.x, p.y, { dist: 380, el: 30, az: Math.atan2(-d.dy, d.dx) * DEG });
    },
    seguirLider() {
      if (!sim?.pronta) return;
      const tmp = {};
      cena.seguir(() => {
        const i = sim.cont?.lider;
        if (i == null || i < 0) return null;
        const p = dados.rota.ponto(sim.s[i], 0, tmp);
        return { x: p.x, y: p.y, dx: p.dx, dy: p.dy };
      }, { dist: 60, el: 25 });
    },
    seguirVassoura() {
      if (!sim?.vassoura?.ativo) return;
      const tmp = {};
      cena.seguir(() => { const p = dados.rota.ponto(Math.max(5, sim.vassoura.s - 25), 0, tmp); return { x: p.x, y: p.y, dx: p.dx, dy: p.dy }; }, { dist: 70, el: 25 });
    },
    assistirCerimonia(tipo) { if (jogador.ativo()) cena.setMode('orbita'); cer.assistir(tipo); },
    cameraLivre() {
      if (cena.mode === 'caminhante') { jogador.sair(); return; }
      cena.setMode('orbita');
    },
    modoCaminhante() {
      if (jogador.cw) { jogador.entrar(); painel.fechar(); return; }
      menuCaminhante(ui, app);
    },
    abrirCaminhante() { menuCaminhante(ui, app); },
    certificado() { telaCertificado(ui, app); },
    ajuda() { telaAjuda(ui, dados.rj.atribuicao); },
    confirmarDesistir() {
      confirmar(ui, 'O ônibus de apoio leva você até a chegada, sem tempo no ranking.',
        { titulo: 'Desistir da caminhada?', sim: 'Desistir', nao: 'Continuar caminhando', perigo: true }).then((ok) => { if (ok) jogador.desistir(); });
    },
    camS() { return camS; },
    trocarQualidade() {
      const ord = ['baixa', 'media', 'alta'];
      const q = resolveQuality(ord[(ord.indexOf(cena.quality.name) + 1) % 3]);
      gravarLocal('caminhadaCV.q', q.name);
      cena.applyQuality(q);
      mult.setQuality(q);
      avisar(`Qualidade gráfica: ${q.name}.`, 'info');
    },
    aposConfig() { if (sim && estado.t < tConcentracao(estado.c) - MIN) ligarSim(null); },
    aposLogistica() {
      const lg = estado.c.logistica;
      est.tendas.setCounts({ agua: lg.agua, alimento: lg.alimento, medicacao: lg.medicacao });
      if (sim?.pronta) { const t = estado.t; criarSim(true).avancar(t); estado.log('Logística alterada durante o evento: simulação do dia recalculada.', 'aviso'); }
    },
    aposInscricao() { avisar('Inscrição confirmada! Agora treine e monte sua mochila.', 'bom'); app._menuCaminhante?.(); },
    onPainel() {},
  };
  const hud = new Hud(ui, app);
  // crédito dos dados do mapa (OpenStreetMap e demais fontes pedem atribuição visível); texto completo na Ajuda
  ui.append(h('div.creditos', { title: dados.rj.atribuicao }, '© colaboradores do OpenStreetMap · Overture Maps · Google Open Buildings · Microsoft Buildings · Copernicus DEM'));
  const painel = new Painel(ui, app);
  app.painel = painel;
  jogador.onDesistir = () => app.confirmarDesistir();

  estado.on((ev) => {
    if (ev === 'reset') {
      ligarSim(null);
      const lg = estado.c.logistica;
      est.tendas.setCounts({ agua: lg.agua, alimento: lg.alimento, medicacao: lg.medicacao });
      visual.slotCheg = null;
      visual.jogador = null;
      if (jogador.ativo()) cena.setMode('orbita');
    }
  });

  // ---------------------------------------------------------------- acontecimentos da simulação -> registro
  const ag = { desist: null, vassoura: null };
  const juntar = (k, s, t) => {
    const a = ag[k] ||= { n: 0, s0: Infinity, s1: -Infinity, t0: t, t1: t };
    a.n++; a.s0 = Math.min(a.s0, s); a.s1 = Math.max(a.s1, s); a.t1 = Math.max(a.t1, t);
  };
  const descarregar = (t, tudo = false) => {
    for (const k of ['desist', 'vassoura']) {
      const a = ag[k];
      if (!a || (!tudo && t - a.t0 < 20 * MIN)) continue;
      const k0 = Math.floor(a.s0 / 1000), k1 = Math.floor(a.s1 / 1000); // marco do km em que estavam (a rota tem 50,6 km)
      const tr = k0 === k1 ? `no km ${k0}` : `entre os km ${k0} e ${k1}`;
      if (k === 'desist') estado.log(`${a.n} caminhante${a.n > 1 ? 's passaram' : ' passou'} mal ou ${a.n > 1 ? 'pararam' : 'parou'} ${tr}: ônibus de apoio a caminho.`, 'aviso', a.t1);
      else estado.log(`O ônibus vassoura recolheu ${a.n} caminhante${a.n > 1 ? 's' : ''} ${tr} (tempo limite).`, 'aviso', a.t1);
      ag[k] = null;
    }
  };
  let ultSemOnibus = 0;
  const eventos = (s) => {
    const q = s.feedQ.splice(0);
    let partiu = null, chegou = null;
    for (const ev of q) {
      if (ev.t < (s.silencioAte || 0) - 20 * MIN) continue; // recálculo: não repete o passado
      const r = typeof ev.x === 'number' && s.regs[ev.x];
      switch (ev.tipo) {
        case 'desist': juntar('desist', ev.s, ev.t); break;
        case 'vassoura': juntar('vassoura', ev.s, ev.t); break;
        case 'chegada': {
          const n = s.stats().aPe;
          if (estado.marco('primeiraChegada', `Primeira chegada ao Center Vale: ${r.nome} (${r.bairro}), em ${fmtTempo(ev.t - s.tPartida[ev.x])}!`, 'bom', ev.t)) avisar(`Primeira chegada: ${r.nome}, ${fmtTempo(ev.t - s.tPartida[ev.x])}!`, 'bom');
          for (const m of [10, 100, 500, 1000, 1500, 2000, 2500]) if (n >= m) estado.marco(`cheg${m}`, `${m.toLocaleString('pt-BR')} caminhantes já chegaram a pé ao Center Vale.`, 'bom', ev.t);
          break;
        }
        case 'apoioChegou': estado.log(`Ônibus de apoio deixou ${ev.x} caminhante${ev.x > 1 ? 's' : ''} na chegada.`, 'info', ev.t); break;
        case 'voltaPartiu': (partiu ||= { n: 0, p: 0, t: ev.t }).n++; partiu.p += ev.x.pass.length; break;
        case 'voltaChegou': (chegou ||= { n: 0, p: 0, t: ev.t }).n++; chegou.p += ev.x.pass.length; break;
        case 'semOnibus':
          if (ev.t - ultSemOnibus > 30 * MIN) {
            ultSemOnibus = ev.t;
            estado.log(`Fila do ônibus de volta: ${ev.x} pessoas esperando e nenhum ônibus livre. Aumente a frota em Logística.`, 'critico', ev.t);
            avisar(`${ev.x} pessoas esperando ônibus de volta e nenhum livre: aumente a frota (Painel > Logística).`, 'critico');
          }
          break;
        default: break;
      }
    }
    if (partiu) estado.log(`${partiu.n} ônibus ${partiu.n > 1 ? 'partiram' : 'partiu'} para Taubaté com ${partiu.p} caminhantes.`, 'info', partiu.t);
    if (chegou) estado.log(`${chegou.n} ônibus de volta ${chegou.n > 1 ? 'chegaram' : 'chegou'} a Taubaté (${chegou.p} caminhantes em casa).`, 'bom', chegou.t);
  };

  // marcos do calendário
  const marcosCalendario = (t) => {
    const c = estado.c;
    if (t >= c.inscAbre) estado.marco('inscAbre', 'Inscrições abertas! Gratuitas, pelo site (simulado), só para moradores de Taubaté.', 'bom', c.inscAbre);
    if (t >= c.inscFecha) estado.marco('inscFecha', `Inscrições encerradas com ${estado.ativasN.toLocaleString('pt-BR')} inscritos.`, 'info', c.inscFecha);
    if (t >= tConcentracao(c)) estado.marco('conc', 'Concentração aberta no Jardim Gurilândia: entrega de kits e cerimônia de abertura.', 'info', tConcentracao(c));
    if (t >= tLargada(c)) estado.marco('largada', `Largada! ${(sim?.presentes ?? estado.ativasN).toLocaleString('pt-BR')} caminhantes rumo ao Center Vale Shopping.`, 'bom', tLargada(c));
    if (t >= tLimite(c)) estado.marco('limite', 'Tempo limite: o ônibus vassoura chegou ao Center Vale.', 'info', tLimite(c));
    if (t >= tEncerramento(c)) estado.marco('encerr', 'Começou a cerimônia de encerramento no Center Vale Shopping.', 'info', tEncerramento(c));
    if (sim?.pronta && t > tFimEncerramento(c)) {
      const fim = sim.fimVolta();
      if (fim && t >= fim && estado.marco('fim', 'Todos os ônibus de volta chegaram a Taubaté. Evento concluído!', 'bom', fim)) arquivar();
    }
  };
  const arquivar = () => {
    const res = sim.resultados(jogador.resultado());
    const s = sim.stats();
    estado.d.historico.push({ edicao: estado.d.edicao || 1, data: estado.c.dia, inscritos: estado.ativasN, presentes: s.presentes, aPe: s.aPe, apoio: s.apoioChegou,
      top: res.slice(0, 10).map((r) => ({ nome: r.nome, tempo: r.tempo, bairro: r.bairro, jogador: !!r.jogador })), jogador: estado.jog.certificado });
    estado.salvar(true);
    avisar('Evento concluído! Veja o ranking no Painel do Dono e crie a próxima edição quando quiser.', 'bom');
  };

  // desacelera o tempo nas cerimônias (se estiver muito rápido)
  const marcosLentos = () => { const c = estado.c; return [tConcentracao(c), tLargada(c) - MIN, tEncerramento(c)]; };

  // ---------------------------------------------------------------- ciclo principal
  let camS = 0, camT = 0, saveT = performance.now(), tSim = 0;
  let tPrev = estado.t; // inclui saltos feitos fora do ciclo ("Pular", treinos)
  estado.on((ev) => { if (ev === 'reset') tPrev = estado.t; });
  cena.onFrame((dt, now) => {
    const r = estado.relogio;
    const t0 = r.t;
    let lim = Infinity;
    if (r.k > 60) lim = marcosLentos().find((m) => m > t0) ?? Infinity;
    r.tick(dt, lim);
    if (lim !== Infinity && r.t >= lim) {
      r.setVel('min');
      const tipo = cer.qual(r.t + 1);
      avisar(tipo === 'abertura' && r.t < tLargada(estado.c) - 2 * MIN ? 'Cerimônia de abertura começando: tempo em 1 min/s.' : tipo === 'encerramento' ? 'Cerimônia de encerramento começando: tempo em 1 min/s.' : 'Contagem regressiva para a largada!', 'info');
      if (tipo && cena.mode !== 'caminhante') app.assistirCerimonia(tipo);
    }
    const t = r.t;
    estado.sincronizar(t);
    const c = estado.c;
    // simulação: começa na concentração; refeita do zero se a página abrir no meio do dia
    if (!sim && t >= tConcentracao(c) - MIN && t < tVolta(c, 'voltaUltima') + 2 * D) criarSim(t > tConcentracao(c) + 5 * MIN);
    if (sim?.pronta) {
      const a = performance.now();
      sim.avancar(t);
      tSim = performance.now() - a;
      if (now - (sim.statsT || 0) > 250 || r.k > 600) { sim.stats(); sim.statsT = now; }
      eventos(sim);
      descarregar(t);
    }
    jogador.update(dt, Math.max(0, t - tPrev));
    tPrev = t;
    marcosCalendario(t);
    cer.update(dt, now);
    visual.update(dt, now);
    est.update(dt, now);
    cena.setTime(horasDoDia(t), diaDoAno(t));
    // posição da câmera na rota (barra de baixo)
    if (now - camT > 400) {
      camT = now;
      const tg = cena.mode === 'caminhante' && jogador.cw ? null : cena.orbit.target;
      camS = tg ? dados.rota.projetar(tg.x, -tg.z).s : jogador.cw.s;
      const d = tg ? dados.rota.projetar(tg.x, -tg.z).d : 0;
      if (d > 3000) camS = null;
    }
    hud.update(now);
    painel.tick(now);
    if (now - saveT > 10000 || (estado.dirty && now - saveT > 3000)) { saveT = now; estado.salvar(true); }
  });
  window.addEventListener('beforeunload', () => estado.salvar(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) estado.salvar(true); });

  // ---------------------------------------------------------------- começo
  const t = estado.t;
  cena.setTime(horasDoDia(t), diaDoAno(t), true);
  const vista = params.get('vista');
  const ar = dados.rj.arenas.largada;
  cena.lookAt(ar.x, ar.y, { dist: 420, el: 30, az: Math.atan2(-ar.ux, -ar.uy) * DEG + 25, instant: true });
  await cena.mundo.settle(ar.x, ar.y, 400, 30000, (f) => progress(0.65 + 0.35 * f, 'Carregando prédios e ruas…'));
  cena.start();
  loading.classList.add('done');
  window.jogo = { app, estado, cena, est, cer, jogador, visual, get sim() { return sim; }, tSim: () => tSim };
  const inicio = (papel) => {
    som.unlock();
    if (papel === 'dono') { painel.abrir('geral'); avisar('Use a barra de cima para acelerar o tempo (1 h/s, 1 dia/s) ou pular para os marcos.', 'info'); }
    else if (papel === 'caminhante') menuCaminhante(ui, app);
    else { app.camera('rota'); avisar('Arraste para girar, roda do mouse para aproximar. Clique na barra da rota para voar até um km.', 'info'); }
  };
  if (vista) { if (vista === 'cerimonia') { const tp = cer.qual(estado.t); if (tp) app.assistirCerimonia(tp); } else app.camera(vista); }
  if (params.get('intro') !== '0') telaAbertura(ui, app, { onEscolha: inicio });
  window.pronto = true;
}

main().catch((e) => { console.error(e); progress(0, `Erro: ${e.message || e}`); });
