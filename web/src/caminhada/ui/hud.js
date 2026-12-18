// Interface sobre a cena: barra de cima (relógio do jogo, velocidades, pular para marcos, modos e
// câmeras), barra da rota (50 km com paradas, pelotões, líder, ônibus vassoura e você), acontecimentos,
// legenda das cerimônias e o painel do caminhante (barras de hidratação, energia e saúde, itens,
// próximas tendas, passaporte).
import { h, nf, kmTxt } from './base.js';
import { VELOCIDADES, fmtData, fmtHoraSeg, fmtHora, fmtDataCurta, fmtTempo } from '../relogio.js';
import { FASES, tLargada, tConcentracao, tEncerramento, tLimite, tVolta } from '../estado.js';
import { ITENS, RITMOS } from '../jogador.js';

const MIN = 60e3;
const ESTADOS_J = {
  concentracao: 'Na concentração', andando: 'Caminhando', descanso: 'Descansando na parada', tenda: 'Parado na tenda', aguardando: 'Aguardando o ônibus de apoio',
  apoio: 'No ônibus de apoio', chegou: 'Na área de chegada', fila: 'Na fila do ônibus de volta', embarcado: 'No ônibus de volta para Taubaté', casa: 'Em casa, em Taubaté',
};

export class Hud {
  constructor(root, app) {
    this.app = app;
    this.root = root;
    this.t = 0;
    this.build();
  }

  get e() { return this.app.estado; }

  build() {
    const app = this.app;
    // ---- barra de cima
    this.fase = h('span.chip');
    this.data = h('span.data');
    this.hora = h('strong.hora');
    this.vels = h('div.vels', { role: 'group', 'aria-label': 'Velocidade do tempo' }, VELOCIDADES.map((v) => h('button', { 'data-vel': v.id, title: v.nome, 'aria-label': v.nome, onclick: () => app.setVel(v.id) }, v.rot)));
    this.pularBtn = h('button.btn-topo', { 'aria-haspopup': 'menu', onclick: (ev) => { ev.stopPropagation(); this.menuPular(); } }, 'Pular ▾');
    this.camBtn = h('button.btn-topo', { 'aria-haspopup': 'menu', onclick: (ev) => { ev.stopPropagation(); this.menuCamera(); } }, 'Câmera ▾');
    this.somBtn = h('button.btn-topo.som', { 'aria-pressed': String(!app.som.mudo), onclick: () => { app.som.unlock(); app.som.setMudo(!app.som.mudo); this.somBtn.setAttribute('aria-pressed', String(!app.som.mudo)); }, title: 'Ligar ou desligar os sons (buzina, fogos)' }, 'Som');
    this.topo = h('header.topo', null,
      h('div.marca', null, h('span.sol', { 'aria-hidden': 'true' }), h('div', null, h('strong', null, 'Caminhada Center Vale'), this.fase)),
      h('div.relogio', null, h('div.dh', null, this.data, this.hora), this.vels, this.pularBtn),
      h('nav.modos', null,
        h('button.btn-topo.prim', { onclick: () => app.painel.alternar() }, 'Painel do Dono'),
        h('button.btn-topo', { onclick: () => app.abrirCaminhante() }, 'Caminhante'),
        this.camBtn, this.somBtn,
        h('button.btn-topo', { onclick: () => app.ajuda(), title: 'Como jogar', 'aria-label': 'Ajuda' }, '?')));
    this.menu = h('div.menu-pop', { role: 'menu', hidden: true });
    document.addEventListener('click', () => { this.menu.hidden = true; });
    // ---- barra da rota
    this.rotaSvgBox = h('div.rota-box', { title: 'Clique para ver este trecho da rota' });
    this.rotaNomes = h('div.rota-nomes', { 'aria-hidden': 'true' });
    this.rotaInfo = h('div.rota-info');
    this.rotaBar = h('footer.rota-bar', null, this.rotaInfo, this.rotaNomes, this.rotaSvgBox);
    this.buildRota();
    // ---- acontecimentos
    this.feedLista = h('ol.feed-lista', { 'aria-live': 'off' });
    this.feedBtn = h('button.feed-btn', { onclick: () => { this.feed.classList.toggle('fechado'); this.feedBtn.setAttribute('aria-expanded', String(!this.feed.classList.contains('fechado'))); } , 'aria-expanded': 'true' }, 'Acontecimentos');
    this.feed = h('aside.feed', { 'aria-label': 'Acontecimentos do evento' }, this.feedBtn, this.feedLista);
    // ---- legenda das cerimônias
    this.legenda = h('div.legenda', { hidden: true, 'aria-live': 'polite' });
    // ---- caminhante
    this.hudJ = h('div.hud-j', { hidden: true });
    this.chipJ = h('button.chip-j', { hidden: true, onclick: () => app.modoCaminhante() });
    this.root.append(this.topo, this.menu, this.feed, this.legenda, this.hudJ, this.chipJ, this.rotaBar);
    this.lastFeed = -1;
  }

  // ---------------------------------------------------------------- menus
  abrirMenu(btn, itens) {
    const r = btn.getBoundingClientRect();
    this.menu.innerHTML = '';
    for (const it of itens) {
      if (!it) continue;
      if (it.sep) { this.menu.append(h('div.menu-sep', null, it.sep)); continue; }
      this.menu.append(h('button', { role: 'menuitem', disabled: it.disabled, onclick: () => { this.menu.hidden = true; it.fn(); } }, h('span', null, it.txt), it.sub ? h('small', null, it.sub) : null));
    }
    this.menu.style.left = `${Math.min(window.innerWidth - 300, r.left)}px`;
    this.menu.style.top = `${r.bottom + 6}px`;
    this.menu.hidden = false;
  }

  menuPular() {
    const e = this.e, c = e.c, t = e.t;
    const L0 = tLargada(c);
    const marcos = [
      ['Abertura das inscrições', c.inscAbre + MIN], ['Última semana de inscrições', c.inscFecha - 7 * 24 * 3600e3], ['Encerramento das inscrições', c.inscFecha],
      ['Concentração e cerimônia de abertura', tConcentracao(c)], ['Contagem regressiva da largada', L0 - 2 * MIN], ['Primeiros chegando ao Center Vale', L0 + 7.6 * 3600e3],
      ['Tempo limite (ônibus vassoura)', tLimite(c) - 10 * MIN], ['Cerimônia de encerramento', tEncerramento(c)], ['Show de fogos', tEncerramento(c) + (c.cerimonias.encerramento.find((x) => x.fogos)?.min ?? 28) * MIN],
      ['Últimos ônibus de volta', tVolta(c, 'voltaUltima')],
    ];
    this.abrirMenu(this.pularBtn, [{ sep: 'Avançar o relógio do jogo até…' }, ...marcos.map(([txt, tm]) => ({ txt, sub: fmtData(tm) + ' · ' + fmtHora(tm), disabled: tm <= t, fn: () => this.app.pular(tm) })),
      { sep: 'Ou avançar' }, { txt: '+1 hora', fn: () => this.app.pular(t + 3600e3) }, { txt: '+1 dia', fn: () => this.app.pular(t + 24 * 3600e3) }, { txt: '+1 semana', fn: () => this.app.pular(t + 7 * 24 * 3600e3) }]);
  }

  menuCamera() {
    const app = this.app;
    const sim = app.getSim();
    const tipo = app.cer.qual(this.e.t);
    this.abrirMenu(this.camBtn, [
      { sep: 'Vistas' },
      { txt: 'Rota inteira (vista do alto)', fn: () => app.camera('rota') },
      { txt: 'Largada · Jardim Gurilândia', fn: () => app.camera('largada') },
      { txt: 'Chegada · Center Vale Shopping', fn: () => app.camera('chegada') },
      ...app.dados.rota.paradas.filter((p) => p.tipo === 'parada').map((p) => ({ txt: `Parada: ${p.nome}`, sub: `km ${nf(p.km, 1)}`, fn: () => app.camera(p.id) })),
      { sep: 'Acompanhar' },
      tipo ? { txt: `Assistir à ${tipo === 'abertura' ? 'cerimônia de abertura' : 'cerimônia de encerramento'}`, fn: () => app.assistirCerimonia(tipo) } : null,
      { txt: 'Pelotão da frente', disabled: !(sim?.pronta && sim.cont?.lider >= 0), fn: () => app.seguirLider() },
      { txt: 'Ônibus vassoura', disabled: !sim?.vassoura?.ativo, fn: () => app.seguirVassoura() },
      { txt: 'Você (caminhante)', disabled: !app.jogador.cw, fn: () => app.modoCaminhante() },
      { sep: 'Opções' },
      { txt: `Rótulos das paradas: ${app.est.showLabels === false ? 'não' : 'sim'}`, fn: () => { app.est.showLabels = app.est.showLabels === false; } },
      { txt: `Qualidade gráfica: ${app.cena.quality.name}`, sub: 'baixa → média → alta', fn: () => app.trocarQualidade() },
    ]);
  }

  // ---------------------------------------------------------------- barra da rota
  buildRota() {
    const rota = this.app.dados.rota;
    const L = rota.L;
    const NS = 'http://www.w3.org/2000/svg';
    const S = (tag, a = {}) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) el.setAttribute(k, v); return el; };
    const svg = S('svg', { viewBox: '0 0 1000 44', preserveAspectRatio: 'none', class: 'rota-svg', role: 'img', 'aria-label': 'Rota de 50 km com as paradas; clique para ver um trecho' });
    const x = (s) => 10 + (s / L) * 980;
    this.dens = [];
    for (let i = 0; i < 11; i++) {
      const r = S('rect', { x: x(i * 5000) + 1, width: Math.max(1, x(Math.min(L, (i + 1) * 5000)) - x(i * 5000) - 2), y: 22, height: 0, fill: '#338ced' });
      svg.append(r);
      this.dens.push(r);
    }
    svg.append(S('rect', { x: 10, y: 23, width: 980, height: 4, rx: 2, fill: '#3a4450' }));
    for (let k = 0; k <= 50; k += 10) {
      svg.append(S('line', { x1: x(k * 1000), x2: x(k * 1000), y1: 29, y2: 32, stroke: '#7b8794', 'vector-effect': 'non-scaling-stroke' }));
      const tx = S('text', { x: x(k * 1000), y: 42, 'text-anchor': 'middle', fill: '#9c9c9c', 'font-size': 9 });
      tx.textContent = `${k} km`;
      svg.append(tx);
    }
    for (const p of rota.paradas) {
      svg.append(S('rect', { x: x(p.s) - 2.5, y: 21.5, width: 5, height: 7, rx: 2.5, fill: p.tipo === 'parada' ? '#1fb3a9' : '#ff8a3d', stroke: '#0c0f13', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }));
    }
    this.mLider = S('path', { d: 'M0,0 l-4,-7 h8 z', fill: '#ffc93c', visibility: 'hidden' });
    this.mVass = S('rect', { x: -5, y: -6, width: 10, height: 6, rx: 1.5, fill: '#f18a59', visibility: 'hidden' });
    this.mJog = S('path', { d: 'M0,0 l-5,-9 h10 z', fill: '#ffffff', stroke: '#ffc93c', 'stroke-width': 1.5, visibility: 'hidden' });
    this.mCam = S('path', { d: 'M0,-4 l4,4 l-4,4 l-4,-4 z', fill: '#d6dde4', opacity: 0.8 });
    svg.append(this.mLider, this.mVass, this.mJog, this.mCam);
    svg.addEventListener('click', (ev) => {
      const r = svg.getBoundingClientRect();
      const f = (((ev.clientX - r.left) / r.width) * 1000 - 10) / 980;
      this.app.cameraKm(Math.min(L, Math.max(0, f * L)));
    });
    this.rotaX = x;
    this.rotaSvgBox.append(svg);
    // nomes das paradas em HTML (sem distorção); os que se encostam são empurrados para a esquerda
    this.nomesEl = rota.paradas.map((p) => {
      const sp = h(`span.${p.tipo}`, { style: { left: `${(x(p.s) / 10).toFixed(2)}%` } }, p.tipo === 'largada' ? 'Gurilândia' : p.tipo === 'chegada' ? 'Center Vale' : p.curto || p.nome);
      this.rotaNomes.append(sp);
      return sp;
    });
    const arrumar = () => {
      const els = this.nomesEl;
      for (const e of els) e.style.marginLeft = '0px';
      for (let i = els.length - 2; i >= 0; i--) {
        const a = els[i].getBoundingClientRect(), b = els[i + 1].getBoundingClientRect();
        const sobra = a.right + 6 - b.left;
        if (sobra > 0) els[i].style.marginLeft = `${-sobra}px`;
      }
    };
    requestAnimationFrame(arrumar);
    window.addEventListener('resize', () => requestAnimationFrame(arrumar));
  }

  // ---------------------------------------------------------------- atualização (~6x por segundo)
  update(now) {
    if (now - this.t < 160) return;
    this.t = now;
    const app = this.app, e = this.e, c = e.c, t = e.t;
    const f = e.fase(t);
    this.fase.textContent = FASES[f].nome;
    this.fase.className = `chip ${FASES[f].cor}`;
    this.data.textContent = fmtData(t);
    this.hora.textContent = fmtHoraSeg(t);
    for (const b of this.vels.children) b.classList.toggle('on', b.dataset.vel === e.relogio.vel);
    // rota
    const sim = app.getSim();
    const x = this.rotaX;
    const tr = sim?.pronta ? sim.cont?.trechos : null;
    const mx = tr ? Math.max(1, ...tr) : 1;
    this.dens.forEach((r, i) => { const v = tr ? tr[i] || 0 : 0; const hgt = v ? 2 + (v / mx) * 18 : 0; r.setAttribute('y', 22 - hgt); r.setAttribute('height', hgt); });
    const pos = (el, s, y) => { if (s == null || s < 0) { el.setAttribute('visibility', 'hidden'); return; } el.setAttribute('visibility', 'visible'); el.setAttribute('transform', `translate(${x(s)},${y})`); };
    pos(this.mLider, sim?.pronta && sim.cont?.lider >= 0 ? sim.cont.liderS : null, 22);
    pos(this.mVass, sim?.vassoura?.ativo ? sim.vassoura.s : null, 22);
    const jw = app.jogador.cw;
    pos(this.mJog, jw && ['andando', 'descanso', 'tenda', 'aguardando', 'apoio'].includes(jw.estado) ? jw.s : null, 22);
    const camS = app.camS();
    pos(this.mCam, camS, 25);
    let info = '';
    if (sim?.pronta && sim.cont) {
      const s = sim.cont;
      info = `${nf(s.porEstado[2] + s.porEstado[3])} na rota · ${nf(s.aPe + s.apoioChegou)} chegaram`;
      if (s.lider >= 0) info += ` · frente no km ${nf(s.liderS / 1000, 1)}`;
      if (sim.vassoura.ativo) info += ` · vassoura no km ${nf(sim.vassoura.s / 1000, 1)}`;
    } else info = `${nf(e.ativasN)} inscritos · largada ${fmtDataCurta(c.dia)} às ${c.largada}`;
    this.rotaInfo.textContent = info;
    this.feedUpdate();
    this.legendaUpdate(t);
    this.caminhanteUpdate();
  }

  feedUpdate() {
    const feed = this.e.d.feed;
    const key = feed.length ? `${feed.length}:${feed[feed.length - 1].t}` : '0';
    if (key === this.lastFeed) return;
    this.lastFeed = key;
    this.feedLista.innerHTML = '';
    const ult = feed.slice(-60).map((it, i) => [it, i]).sort((a, b) => b[0].t - a[0].t || b[1] - a[1]).slice(0, 40);
    for (const [it] of ult) {
      this.feedLista.append(h(`li.${it.tipo || 'info'}`, null, h('time', null, `${fmtDataCurta(it.t)} ${fmtHora(it.t)}`), h('span', null, it.txt)));
    }
  }

  legendaUpdate(t) {
    const app = this.app;
    const L = app.cer.textoLegenda(t);
    if (!L || app.cena.mode === 'caminhante' && !app.cer.qual(t)) { this.legenda.hidden = true; this.legKey = ''; return; }
    const key = `${L.nome}|${L.atual}|${L.prox}|${app.cena.mode}`;
    this.legenda.hidden = false;
    if (key === this.legKey) return;
    this.legKey = key;
    this.legenda.innerHTML = '';
    this.legenda.append(...[h('div.leg-tag', null, `${L.nome} · ${L.local}`), h('div.leg-atual', null, L.atual), L.prox ? h('div.leg-prox', null, `A seguir: ${L.prox}`) : null,
      h('div.leg-acoes', null, app.cena.mode === 'cinema' ? h('button.btn-mini', { onclick: () => app.cameraLivre() }, 'Câmera livre')
        : h('button.btn-mini', { onclick: () => app.assistirCerimonia(L.tipo) }, '▶ Assistir'))].filter(Boolean));
  }

  // painel do caminhante: estrutura criada uma vez; a cada atualização só textos e larguras mudam
  // (recriar os botões a cada quadro faria cliques se perderem)
  montarCaminhante() {
    const app = this.app, j = app.jogador;
    const bar = (rot, cls) => {
      const fill = h(`i.${cls}`), val = h('strong');
      const el = h('div.hbar', { role: 'meter', 'aria-label': rot, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('span', null, rot), h('div.trilho', null, fill), val);
      return { el, fill, val };
    };
    const K = this.kj = {};
    K.msg = h('strong'); K.km = h('span');
    K.bars = { hid: bar('Hidratação', 'hid'), ene: bar('Energia', 'ene'), sau: bar('Saúde', 'sau') };
    K.info = h('div.hud-info');
    K.prox = h('div.hud-prox');
    const nomes = { agua: 'Água', isotonico: 'Isotônico', frutas: 'Fruta', barras: 'Barra', curativos: 'Curativo', medicacao: 'Remédio' };
    K.itens = {};
    const itens = h('div.itens-j', null, Object.keys(nomes).map((k) => {
      const qt = h('strong');
      const b = h('button.item-j', { onclick: () => j.usar(k), title: ITENS[k].nome }, h('kbd', null, ITENS[k].tecla), h('span', null, nomes[k]), qt);
      K.itens[k] = { b, qt };
      return b;
    }));
    K.carimbos = new Map();
    const pas = h('div.passaporte', { 'aria-label': 'Passaporte: carimbos das paradas' }, app.dados.rota.paradas.filter((p) => p.tipo === 'parada').map((p) => {
      const sp = h('span.carimbo', { title: p.nome }, p.curto || p.nome);
      K.carimbos.set(p.id, sp);
      return sp;
    }));
    K.acoes = h('div.acoes-j');
    K.acoesKey = '';
    this.hudJ.append(h('div.hud-topo', null, K.msg, K.km), h('div.hbars', null, K.bars.hid.el, K.bars.ene.el, K.bars.sau.el), K.info, K.prox, itens, pas, K.acoes,
      h('div.teclas', null, 'Espaço andar/parar · A/D lados · Shift acelerar · C ritmo · E tenda · R descansar · 1–6 itens · V câmera · arraste para olhar'));
  }

  caminhanteUpdate() {
    const app = this.app, j = app.jogador;
    const d = j.hud();
    const ativo = app.cena.mode === 'caminhante';
    this.hudJ.hidden = !(d && ativo);
    this.chipJ.hidden = !(d && !ativo && d.estado !== 'casa');
    if (!d) return;
    if (!ativo) {
      this.chipJ.textContent = `Você: ${ESTADOS_J[d.estado]}${['andando', 'descanso', 'tenda'].includes(d.estado) ? ` · km ${nf(d.s / 1000, 1)} · hidratação ${Math.round(d.hid)}% · energia ${Math.round(d.ene)}% · saúde ${Math.round(d.sau)}%` : ''} — ver`;
      return;
    }
    if (!this.kj) this.montarCaminhante();
    const K = this.kj;
    const dist = (m) => (m == null ? '—' : m < 1000 ? `${Math.round(m)} m` : `${nf(m / 1000, 1)} km`);
    let msg = ESTADOS_J[d.estado];
    if (d.estado === 'concentracao') msg += ` · sua largada às ${fmtHora(d.tPartida)}`;
    if (d.estado === 'andando' && d.parar) msg += ` · indo à tenda de ${['água', 'alimento', 'medicação'][d.parar.kind]} (${dist(d.parar.s - d.s)})`;
    if (d.estado === 'andando' && !d.andar) msg = 'Parado (Espaço para andar)';
    if (d.estado === 'chegou' || d.estado === 'fila') msg += d.viaApoio ? ' · chegou de ônibus de apoio' : ` · tempo ${fmtTempo(d.cert?.tempo ?? d.tempo)}${d.cert ? ` · ${d.cert.pos}º lugar` : ''}`;
    K.msg.textContent = msg;
    K.km.textContent = `${kmTxt(d.s)} de ${nf(d.L / 1000, 1)} · ${d.tempo != null ? fmtTempo(d.tempo) : '—'}`;
    for (const k of ['hid', 'ene', 'sau']) {
      const v = d[k], B = K.bars[k];
      B.fill.style.width = `${v.toFixed(1)}%`;
      B.fill.classList.toggle('baixo', v < 25);
      B.val.textContent = `${Math.round(v)}%`;
      B.el.setAttribute('aria-valuenow', Math.round(v));
    }
    const info = [`Ritmo ${RITMOS[d.ritmo].nome.toLowerCase()} · ${nf(d.vel, 1)} km/h`, `${nf(d.T, 0)} °C`];
    if (d.bolhas) info.push(`! ${d.bolhas} bolha(s)`);
    if (d.usaRemedio) info.push(d.remedio ? 'Medicação tomada' : '! Medicação às 12:00');
    info.push(d.auto ? 'Assistente ligado (T)' : 'Assistente desligado (T)');
    const infoTxt = info.join('   ·   ');
    if (K.info.textContent !== infoTxt) K.info.textContent = infoTxt;
    const prox = `Água ${dist(d.prox[0])}   ·   Alimento ${dist(d.prox[1])}   ·   Medicação ${dist(d.prox[2])}   ·   ${d.parada ? `Parada ${d.parada.nome}: ${dist(d.parada.s - d.s)}` : `Chegada: ${dist(d.L - d.s)}`}`;
    if (K.prox.textContent !== prox) K.prox.textContent = prox;
    for (const [k, it] of Object.entries(K.itens)) { it.qt.textContent = d.mochila[k]; it.b.disabled = !d.mochila[k]; }
    for (const cb of d.carimbos) K.carimbos.get(cb.id)?.classList.toggle('ok', !!cb.t);
    const key = `${!!d.cert}|${d.estado}`;
    if (key !== K.acoesKey) {
      K.acoesKey = key;
      K.acoes.innerHTML = '';
      K.acoes.append(...[
        d.cert ? h('button.btn-mini', { onclick: () => app.certificado() }, 'Certificado') : null,
        d.estado === 'chegou' ? h('button.btn-mini', { onclick: () => j.embarcar() }, 'Embarcar no ônibus de volta') : null,
        ['andando', 'descanso', 'tenda'].includes(d.estado) ? h('button.btn-mini.perigo', { onclick: () => app.confirmarDesistir() }, 'Desistir') : null,
        h('button.btn-mini', { onclick: () => app.abrirCaminhante() }, 'Mochila e treinos'),
        h('button.btn-mini', { onclick: () => app.cameraLivre() }, 'Sair da câmera')].filter(Boolean));
    }
  }
}
