// As duas cerimônias do evento: a de abertura (concentração na arena do Jardim Gurilândia, antes da
// largada) e a de encerramento (na chegada, ao lado do Center Vale). A programação vem do Painel do Dono;
// aqui ela vira conteúdo dos telões (contagem regressiva, doadores, pódio, homenagens), pose da plateia,
// legenda na tela, tomadas de câmera de cinema, buzina da largada, confete e fogos à noite.
import * as THREE from 'three';
import { POSE } from './pessoas.js';
import { tLargada, tEncerramento, tConcentracao, tFimEncerramento, tVolta } from './estado.js';
import { fmtHora, fmtTempo, fmtDur, fmtDataCurta } from './relogio.js';
import { EST } from './simulacao.js';
import { lerLocal, gravarLocal } from './armazem.js';

const MIN = 60e3, H = 3600e3, D = 24 * H;
const NOMES = { abertura: 'Cerimônia de abertura', encerramento: 'Cerimônia de encerramento' };
const km = (s) => (s / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// ------------------------------------------------------------------ sons sintetizados (sem arquivos)
export class Som {
  constructor() { this.ctx = null; this.mudo = lerLocal('caminhadaCV.mudo') === '1'; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { this.ctx = null; }
  }
  setMudo(m) { this.mudo = m; gravarLocal('caminhadaCV.mudo', m ? '1' : '0'); }
  ok() { return this.ctx && !this.mudo && this.ctx.state === 'running'; }
  // buzina de largada (dois tons de corneta)
  buzina(dur = 1.6) {
    if (!this.ok()) return;
    const a = this.ctx, t = a.currentTime;
    const out = a.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(0.16, t + 0.05);
    out.gain.setValueAtTime(0.16, t + dur - 0.2);
    out.gain.linearRampToValueAtTime(0, t + dur);
    const f = a.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 2200;
    f.connect(out); out.connect(a.destination);
    for (const fr of [349, 440, 523]) {
      const o = a.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = fr;
      o.connect(f); o.start(t); o.stop(t + dur);
    }
  }
  // estouro de fogos (ruído filtrado), com atraso pela distância
  estouro(dist = 200, forte = 1) {
    if (!this.ok()) return;
    const a = this.ctx, t = a.currentTime + Math.min(2, dist / 343);
    const len = Math.floor(a.sampleRate * 0.9);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = a.createBufferSource();
    src.buffer = buf;
    const f = a.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900 + 600 * forte;
    const g = a.createGain();
    g.gain.value = Math.min(0.5, 60 / (dist + 40)) * forte;
    src.connect(f); f.connect(g); g.connect(a.destination);
    src.start(t);
  }
  // "plim" curto (carimbo, item usado)
  plim(fr = 880) {
    if (!this.ok()) return;
    const a = this.ctx, t = a.currentTime;
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(fr, t); o.frequency.exponentialRampToValueAtTime(fr * 1.5, t + 0.08);
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + 0.4);
  }
}

// ------------------------------------------------------------------ partículas (fogos e confete)
function discoTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Particulas {
  constructor(scene, max, { size, additive, intensidade = 1, map = null }) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.kind = new Uint8Array(max); // 0 faísca, 1 foguete subindo, 2 confete
    this.n = 0;
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('color', this.aCol);
    g.setDrawRange(0, 0);
    const m = new THREE.PointsMaterial({ size, vertexColors: true, sizeAttenuation: true, map, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !additive, alphaTest: additive ? 0 : 0.5 });
    m.color.setScalar(intensidade);
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
    this.onBurst = null;
  }

  spawn(x, y, z, vx, vy, vz, r, g, b, life, kind = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.base.set([r, g, b], i * 3);
    this.col.set([r, g, b], i * 3);
    this.life[i] = life;
    this.age[i] = 0;
    this.kind[i] = kind;
  }

  update(dt) {
    let j = 0;
    const P = this.pos, V = this.vel, C = this.col, Bc = this.base;
    for (let i = 0; i < this.n; i++) {
      const age = this.age[i] + dt;
      const k = this.kind[i];
      if (age >= this.life[i]) {
        if (k === 1 && this.onBurst) this.onBurst(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], Bc[i * 3], Bc[i * 3 + 1], Bc[i * 3 + 2]);
        continue;
      }
      const o = i * 3;
      if (k === 2) { // confete: cai devagar balançando
        V[o + 1] = Math.max(-1.1, V[o + 1] - 2.5 * dt);
        P[o] += (V[o] + Math.sin(age * 5 + i) * 0.6) * dt;
        P[o + 1] += V[o + 1] * dt;
        P[o + 2] += (V[o + 2] + Math.cos(age * 4 + i) * 0.6) * dt;
      } else {
        const drag = k === 0 ? Math.exp(-1.6 * dt) : 1;
        V[o] *= drag; V[o + 1] = V[o + 1] * drag - (k === 0 ? 4.5 : 1.5) * dt; V[o + 2] *= drag;
        P[o] += V[o] * dt; P[o + 1] += V[o + 1] * dt; P[o + 2] += V[o + 2] * dt;
      }
      const f = k === 0 ? Math.pow(1 - age / this.life[i], 1.6) * (0.75 + 0.25 * Math.sin(age * 30 + i)) : 1;
      // compacta (mantém só as vivas)
      if (j !== i) {
        P[j * 3] = P[o]; P[j * 3 + 1] = P[o + 1]; P[j * 3 + 2] = P[o + 2];
        V[j * 3] = V[o]; V[j * 3 + 1] = V[o + 1]; V[j * 3 + 2] = V[o + 2];
        Bc[j * 3] = Bc[o]; Bc[j * 3 + 1] = Bc[o + 1]; Bc[j * 3 + 2] = Bc[o + 2];
        this.life[j] = this.life[i]; this.kind[j] = k;
      }
      this.age[j] = age;
      C[j * 3] = Bc[j * 3] * f; C[j * 3 + 1] = Bc[j * 3 + 1] * f; C[j * 3 + 2] = Bc[j * 3 + 2] * f;
      j++;
    }
    this.n = j;
    this.points.geometry.setDrawRange(0, j);
    this.points.visible = j > 0;
    if (j > 0) {
      this.aPos.clearUpdateRanges(); this.aPos.addUpdateRange(0, j * 3); this.aPos.needsUpdate = true;
      this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, j * 3); this.aCol.needsUpdate = true;
    }
  }
}

const CORES_FOGOS = [[1, 0.55, 0.2], [0.25, 0.85, 0.8], [1, 0.85, 0.3], [0.95, 0.3, 0.45], [0.55, 0.45, 1], [0.95, 0.95, 0.95], [0.4, 1, 0.45]];
const CORES_CONFETE = [[0.08, 0.54, 0.54], [1, 0.54, 0.24], [1, 0.79, 0.24], [0.95, 0.95, 0.95], [0.25, 0.45, 0.85]];

// ------------------------------------------------------------------ cerimônias
export class Cerimonias {
  constructor({ cena, dados, estado, est, som }) {
    Object.assign(this, { cena, rota: dados.rota, estado, est, som });
    this.arenas = dados.rj.arenas;
    this.sim = null;
    this.extraResultado = () => null;
    this.cache = { top3: null, t: -1e9 };
    this.lastT = null;
    this.telaoT = 0;
    this.fogosT = 0;
    this.confeteAte = 0;
    this.tex = discoTexture();
    this.fogos = new Particulas(cena.scene, 9000, { size: 2.2, additive: true, intensidade: 3.2, map: this.tex });
    this.confete = new Particulas(cena.scene, 5000, { size: 0.16, additive: false, intensidade: 1 });
    this.fogos.onBurst = (x, y, z, r, g, b) => this.estourar(x, y, z, r, g, b);
    // origem das partículas: perto da chegada (fogos) e da largada (confete)
    const ch = this.arenas.chegada, lg = this.arenas.largada;
    this.origFogos = new THREE.Vector3(ch.palco.x, cena.ground(ch.palco.x, ch.palco.y), -ch.palco.y);
    this.fogos.points.position.copy(this.origFogos);
    this.origConfete = new THREE.Vector3(lg.ancora.x, cena.ground(lg.ancora.x, lg.ancora.y), -lg.ancora.y);
    this.confete.points.position.copy(this.origConfete);
    this.legenda = null;
  }

  // ---------------------------------------------------------------- programação
  programa(tipo) { return [...(this.estado.c.cerimonias[tipo] || [])].sort((a, b) => a.min - b.min); }
  t0(tipo) { const c = this.estado.c; return tipo === 'abertura' ? tLargada(c) : tEncerramento(c); }
  inicio(tipo) { const c = this.estado.c; return tipo === 'abertura' ? tConcentracao(c) : tEncerramento(c); }
  fim(tipo) { const c = this.estado.c; return tipo === 'abertura' ? tLargada(c) + 3 * MIN : tFimEncerramento(c); }
  ativa(t, tipo) { return t >= this.inicio(tipo) && t < this.fim(tipo); }
  qual(t) { return this.ativa(t, 'abertura') ? 'abertura' : this.ativa(t, 'encerramento') ? 'encerramento' : null; }

  item(tipo, t) {
    const prog = this.programa(tipo);
    const m = (t - this.t0(tipo)) / MIN;
    let atual = null, prox = null, idx = -1;
    prog.forEach((x, i) => { if (x.min <= m) { atual = x; idx = i; } else if (!prox) prox = x; });
    return { atual, prox, idx, prog, m };
  }

  poseCrowd(t) {
    const tipo = this.qual(t);
    if (!tipo) return POSE.parado;
    const { atual } = this.item(tipo, t);
    if (!atual) return POSE.parado;
    const p = POSE[atual.pose] ?? POSE.parado;
    return p === POSE.andar ? POSE.torcer : p;
  }

  podioAtivo(t) {
    if (!this.ativa(t, 'encerramento')) return false;
    const { idx, prog } = this.item('encerramento', t);
    const ip = prog.findIndex((x) => x.podio);
    return ip >= 0 && idx >= ip;
  }

  top3() {
    const now = performance.now();
    if (this.cache.top3 && now - this.cache.t < 1000) return this.cache.top3;
    const sim = this.sim;
    let res = [];
    if (sim?.pronta) res = sim.resultados(this.extraResultado()).slice(0, 3);
    else { const x = this.extraResultado(); if (x) res = [x]; }
    this.cache = { t: now, top3: res.map((r) => ({ ...r, seed: r.i != null ? sim.seed[r.i] : 0.42 })) };
    return this.cache.top3;
  }

  // ---------------------------------------------------------------- telões
  telaoLargada(t) {
    const e = this.estado, c = e.c;
    const L0 = tLargada(c);
    const fase = e.fase(t);
    const linha = `Largada ${fmtDataCurta(c.dia)} às ${c.largada} · Jardim Gurilândia → Center Vale Shopping`;
    if (fase === 'pre') return { titulo: 'Inscrições gratuitas a partir de', grande: fmtDataCurta(c.inscAbre), linha };
    if (fase === 'inscricoes') return { titulo: 'Inscritos até agora (só moradores de Taubaté)', grande: e.ativasN.toLocaleString('pt-BR'), linha };
    if (fase === 'preparacao') {
      const falta = L0 - t;
      return { titulo: 'Contagem regressiva para a largada', grande: falta > D ? `${Math.ceil(falta / D)} dias` : fmtDur(falta), linha };
    }
    if (fase === 'abertura' || (t < L0 + 3 * MIN)) {
      const { atual } = this.item('abertura', t);
      const falta = L0 - t;
      if (falta <= 0) return { titulo: 'LARGADA!', grande: 'BOA CAMINHADA!', linha, cor: '#ffc93c' };
      if (atual?.contagem || falta <= 60e3) return { titulo: 'Contagem regressiva', grande: String(Math.ceil(falta / 1000)), linha, cor: '#ffc93c' };
      if (atual?.doadores) {
        const lg = c.logistica;
        return { titulo: 'Obrigado, doadores e voluntários!', linha, lista: [`${lg.agua} pontos de água`, `${lg.alimento} doadores de alimento saudável`, `${lg.medicacao} tendas de medicação`] };
      }
      const mm = Math.floor(falta / MIN), ss = Math.floor((falta % MIN) / 1000);
      return { titulo: atual?.txt || 'Concentração', grande: `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`, linha: `Largada às ${c.largada} · ${e.ativasN.toLocaleString('pt-BR')} inscritos` };
    }
    if (fase === 'caminhada') {
      const s = this.sim?.cont;
      if (!s) return { titulo: 'Boa caminhada!', linha };
      return { titulo: 'Boa caminhada!', linha: 'Acompanhe pelo telão da chegada', lista: [`Na rota: ${(s.porEstado[EST.andando] + s.porEstado[EST.descanso]).toLocaleString('pt-BR')}`,
        s.lider >= 0 ? `Pelotão da frente no km ${km(s.liderS)}` : 'Largada concluída', `Chegaram: ${(s.aPe + s.apoioChegou).toLocaleString('pt-BR')}`] };
    }
    return { titulo: 'Obrigado, Taubaté!', linha: 'Até a próxima edição da Caminhada Center Vale' };
  }

  telaoChegada(t) {
    const e = this.estado, c = e.c;
    const fase = e.fase(t);
    const linha = 'Chegada · Center Vale Shopping · São José dos Campos';
    const s = this.sim?.pronta ? this.sim.cont : null;
    const fmt = (r, k) => `${k + 1}º ${r.nome.split(' ').slice(0, 2).join(' ')} · ${fmtTempo(r.tempo)}`;
    if (fase === 'caminhada') {
      const top = this.top3();
      if (!top.length) return { titulo: 'Aguardando os primeiros caminhantes', grande: s && s.lider >= 0 ? `km ${km(s.liderS)}` : '—', linha };
      return { titulo: `Chegadas a pé: ${(s?.aPe ?? top.length).toLocaleString('pt-BR')}`, lista: top.map(fmt), linha };
    }
    if (fase === 'encerramento') {
      const { atual } = this.item('encerramento', t);
      const lg = c.logistica;
      if (atual?.podio) {
        const top = this.top3();
        return { titulo: 'Os 3 tempos mais rápidos', lista: top.length ? top.map(fmt) : ['Ninguém completou a pé'], linha };
      }
      if (atual?.homenagem) {
        const h = this.sim?.homenageados?.();
        if (h) return { titulo: 'Homenagens', linha, lista: [`Mais experiente: ${h.velho.nome.split(' ')[0]}, ${h.velho.idade} anos`, `Mais jovem: ${h.novo.nome.split(' ')[0]}, ${h.novo.idade} anos`] };
      }
      if (atual?.doadores) return { titulo: 'Obrigado, doadores e voluntários!', linha, lista: [`${lg.agua} pontos de água`, `${lg.alimento} doadores de alimento saudável`, `${lg.medicacao} tendas de medicação`] };
      if (atual?.fogos) return { titulo: 'Obrigado, caminhantes!', grande: '50 KM!', linha, cor: '#ffc93c' };
      if (/embarque/i.test(atual?.txt || '')) {
        return { titulo: 'Ônibus de volta para Taubaté', linha, lista: [`Partidas a cada ${lg.voltaIntervalo} min`, `Última partida às ${lg.voltaUltima}`, `${this.sim?.volta?.length ?? '—'} ônibus na frota`] };
      }
      if (atual?.fim) return { titulo: 'Até a próxima edição!', linha };
      return { titulo: atual?.txt || 'Cerimônia de encerramento', grande: s ? `${(s.aPe + s.apoioChegou).toLocaleString('pt-BR')} chegaram` : '', linha };
    }
    if (fase === 'volta') return { titulo: 'Embarque para Taubaté', linha, lista: [`Na fila: ${s?.esperandoVolta ?? 0}`, `Nos ônibus: ${s?.noOnibusVolta ?? 0}`, `Já em casa: ${s?.emCasa ?? 0}`] };
    if (fase === 'fim') return { titulo: 'Evento concluído. Obrigado!', linha };
    return { titulo: 'Bem-vindos à chegada!', linha };
  }

  // ---------------------------------------------------------------- legenda (texto na tela)
  textoLegenda(t) {
    const tipo = this.qual(t);
    if (!tipo) return null;
    const { atual, prox } = this.item(tipo, t);
    const t0 = this.t0(tipo);
    return {
      tipo, nome: NOMES[tipo], local: tipo === 'abertura' ? 'Arena da largada · Jardim Gurilândia' : 'Arena da chegada · Center Vale Shopping',
      atual: atual?.txt || (tipo === 'abertura' ? 'Concentração' : 'Cerimônia de encerramento'),
      prox: prox ? `${fmtHora(t0 + prox.min * MIN)} · ${prox.txt}` : '',
    };
  }

  // ---------------------------------------------------------------- tomadas de câmera
  P(x, y, h) { return new THREE.Vector3(x, this.cena.ground(x, y) + h, -y); }

  tomadas(tipo) {
    const ar = tipo === 'abertura' ? this.arenas.largada : this.arenas.chegada;
    const pl = ar.palco;
    const ux = ar.ux, uy = ar.uy, px = -uy, py = ux;
    const at = (a, b, h) => this.P(ar.x + ux * a + px * b, ar.y + uy * a + py * b, h);
    const tela = () => this.P(pl.x, pl.y, 6.5);
    const shots = [
      { dur: 11, from: () => [at(-62, 38, 46), tela()], to: () => [at(-58, -34, 40), tela()] },
      { dur: 9, from: () => [at(-6, 6, 1.75), tela()], to: () => [at(1, 3, 1.75), tela()] },
      { dur: 9, from: () => [this.P(pl.x - ux * 6 + px * 6, pl.y - uy * 6 + py * 6, 4.2), at(-8, 0, 1)], to: () => [this.P(pl.x - ux * 6 - px * 6, pl.y - uy * 6 - py * 6, 4.2), at(-8, 0, 1)] },
    ];
    if (tipo === 'abertura') {
      const a = this.rota.ponto(25, 0, {}), b = this.rota.ponto(160, 0, {});
      shots.push({ dur: 9, from: () => [this.P(b.x, b.y, 22), this.P(a.x, a.y, 4)], to: () => [this.P(b.x, b.y, 12), this.P(a.x, a.y, 4)] });
    } else {
      const est = this.est;
      const podio = () => {
        const v = est.stageWorld(est.palcoChegada, new THREE.Vector3(2.6, 2.4, 0));
        return v;
      };
      shots.splice(2, 0, { dur: 9, from: () => [at(-12, 5, 2.4), podio()], to: () => [at(-7, -3, 2.0), podio()] });
      // de trás do palco, por cima do público, com o shopping ao fundo
      shots.splice(1, 0, { dur: 10, from: () => [at(46, 34, 40), at(-190, -110, 6)], to: () => [at(42, 4, 32), at(-190, -110, 6)] });
      shots.push({ dur: 10, from: () => [at(-30, 0, 3), this.P(pl.x + ux * 40, pl.y + uy * 40, 70)], to: () => [at(-20, 10, 3), this.P(pl.x + ux * 40, pl.y + uy * 40, 90)] });
    }
    return shots;
  }

  assistir(tipo = this.qual(this.estado.t)) {
    if (!tipo) return false;
    this.cena.cinema(this.tomadas(tipo));
    return true;
  }

  // ---------------------------------------------------------------- efeitos
  confetes(n = 1600) {
    const R = this.rota;
    for (let k = 0; k < n; k++) {
      const s = 25 + (Math.random() - 0.5) * 6;
      const w = R.largura(25);
      const p = R.ponto(s, (Math.random() - 0.5) * (w + 2), {});
      const x = p.x - this.origConfete.x, z = -p.y - this.origConfete.z;
      const y = this.cena.ground(p.x, p.y) - this.origConfete.y + 6 + Math.random() * 3;
      const c = CORES_CONFETE[k % CORES_CONFETE.length];
      this.confete.spawn(x, y, z, (Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2, c[0], c[1], c[2], 6 + Math.random() * 4, 2);
    }
  }

  foguete() {
    const ar = this.arenas.chegada;
    const a = 35 + Math.random() * 40, b = (Math.random() - 0.5) * 90;
    const x = ar.palco.x + ar.ux * a - ar.uy * b, y = ar.palco.y + ar.uy * a + ar.ux * b;
    const g = this.cena.ground(x, y) - this.origFogos.y;
    const c = CORES_FOGOS[Math.floor(Math.random() * CORES_FOGOS.length)];
    this.fogos.spawn(x - this.origFogos.x, g + 2, -y - this.origFogos.z, (Math.random() - 0.5) * 3, 42 + Math.random() * 12, (Math.random() - 0.5) * 3,
      c[0], c[1], c[2], 1.7 + Math.random() * 0.6, 1);
  }

  estourar(x, y, z, r, g, b) {
    const n = 140 + Math.floor(Math.random() * 120);
    const sp = 15 + Math.random() * 9;
    const duas = Math.random() < 0.35 ? CORES_FOGOS[Math.floor(Math.random() * CORES_FOGOS.length)] : null;
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - u * u);
      const v = sp * (0.85 + Math.random() * 0.3);
      const c = duas && k % 2 ? duas : [r, g, b];
      this.fogos.spawn(x, y, z, rr * Math.cos(th) * v, u * v, rr * Math.sin(th) * v, c[0], c[1], c[2], 1.6 + Math.random() * 1.1, 0);
    }
    const cam = this.cena.camera.position;
    const d = Math.hypot(x + this.origFogos.x - cam.x, y + this.origFogos.y - cam.y, z + this.origFogos.z - cam.z);
    this.som?.estouro(d, 1);
  }

  // ---------------------------------------------------------------- ciclo
  update(dt, now) {
    const e = this.estado, c = e.c, t = e.t;
    const prev = this.lastT ?? t;
    this.lastT = t;
    // buzina e confete no instante da largada
    const L0 = tLargada(c);
    if (prev < L0 && t >= L0 && t - L0 < 10 * MIN) {
      this.som?.buzina();
      this.confetes();
      this.confeteAte = now + 4000;
    }
    if (now < this.confeteAte && Math.random() < 0.5) this.confetes(40);
    // fogos durante o item "fogos" do encerramento (se habilitados)
    if (c.cerimonias.fogos && this.ativa(t, 'encerramento')) {
      const { atual } = this.item('encerramento', t);
      if (atual?.fogos && now > this.fogosT) {
        this.foguete();
        if (Math.random() < 0.3) this.foguete();
        this.fogosT = now + 250 + Math.random() * 650;
      }
    }
    this.fogos.update(dt);
    this.confete.update(dt);
    // telões (no máximo 4x por segundo)
    if (now - this.telaoT > 250) {
      this.telaoT = now;
      this.est.telaoLargada.show(this.telaoLargada(t));
      this.est.telaoChegada.show(this.telaoChegada(t));
    }
  }
}

export { NOMES as NOMES_CERIMONIA };
export const fimDaVolta = (c) => tVolta(c, 'voltaUltima') + 70 * MIN;
