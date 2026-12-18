// Liga a simulação à cena: posição e pose de cada caminhante (concentração, rota, descanso nas paradas,
// espera pelo apoio, área de chegada), voluntários nas tendas, público nos funis, apresentador no palco,
// pódio, ônibus (apoio, vassoura, volta) e o boneco do jogador.
import * as THREE from 'three';
import { EST } from './simulacao.js';
import { POSE, CAMISETA, corPublico } from './pessoas.js';
import { tLargada } from './estado.js';

const MIN = 60e3;

export class Visual {
  constructor({ cena, dados, estado, sim, est, mult, cerimonias }) {
    Object.assign(this, { cena, rota: dados.rota, onibusRota: dados.onibus, estado, sim, est, mult, cer: cerimonias });
    this.arenas = dados.rj.arenas;
    this.L = dados.rota.L;
    this.tmp = {};
    this.tmp2 = {};
    this.slotsLargada = this.slots(this.arenas.largada, 0.62, false);
    this.slotsChegada = this.slots(this.arenas.chegada, 0.7, true);
    this.slotCheg = null;
    this.publico = this.makePublico();
    this.jogador = null; // {x, y, ang, pose, ph, amp}
  }

  // posições na arena: grade com sorteio leve; "doPalco" enche primeiro as fileiras perto do palco
  slots(ar, esp, doPalco) {
    const out = [];
    if (!ar) return out;
    const nd = Math.floor((ar.d - 1) / esp), nw = Math.floor((ar.w - 1) / esp);
    let seed = 1;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let a = 0; a < nd; a++) {
      const row = doPalco ? nd - 1 - a : a;
      for (let b = 0; b < nw; b++) {
        const da = -ar.d / 2 + 0.5 + row * esp + (r() - 0.5) * esp * 0.5;
        const db = -ar.w / 2 + 0.5 + b * esp + (r() - 0.5) * esp * 0.5;
        const x = ar.x + ar.ux * da - ar.uy * db, y = ar.y + ar.uy * da + ar.ux * db;
        out.push([x, y, this.cena.ground(x, y)]);
      }
    }
    // embaralha dentro de cada fileira para não formar linhas perfeitas
    return out;
  }

  makePublico() {
    const out = [];
    let seed = 99;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const add = (s0, s1, n) => {
      for (let k = 0; k < n; k++) {
        const s = s0 + r() * (s1 - s0);
        const side = r() < 0.5 ? -1 : 1;
        const w = this.rota.largura(s);
        const p = this.rota.ponto(s, side * (w / 2 + 1.0 + r() * 1.6), {});
        const ang = Math.atan2(p.dy, p.dx) + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
        out.push({ x: p.x, y: p.y, z: this.cena.ground(p.x, p.y), ang, seed: r(), s });
      }
    };
    add(10, 150, 70);
    add(this.L - 220, this.L - 10, 110);
    for (const pa of this.rota.paradas.filter((q) => q.tipo === 'parada')) add(pa.s - 40, pa.s + 60, 16);
    return out;
  }

  latDe(i, s) {
    const [a, b] = this.rota.faixa(s);
    const w = this.sim.lat[i];
    const wander = 0.35 * Math.sin(s / 41 + this.sim.seed[i] * 40);
    return Math.min(b, Math.max(a, a + (b - a) * w + wander));
  }

  update(dt, now) {
    const t = this.estado.t;
    const m = this.mult;
    const cam = this.cena.camera;
    m.begin(cam);
    const sim = this.sim;
    const pose = this.cer.poseCrowd(t);
    const k = this.estado.relogio.k;
    const ampW = 0.55;
    const tt = now / 1000;
    const camX = cam.position.x, camY = -cam.position.z;
    const far2 = (m.farDist + 60) ** 2;
    const near = (x, y) => (x - camX) ** 2 + (y - camY) ** 2 < far2;
    const arenaLVisivel = this.arenas.largada && near(this.arenas.largada.x, this.arenas.largada.y);
    const arenaCVisivel = this.arenas.chegada && near(this.arenas.chegada.x, this.arenas.chegada.y);
    if (sim.pronta) {
      if (!this.slotCheg || this.slotCheg.length !== sim.n) { this.slotCheg = new Int32Array(sim.n).fill(-1); this.nCheg = 0; }
      const R = this.rota;
      for (let i = 0; i < sim.n; i++) {
        const st = sim.est[i];
        if (st === EST.ausente || st === EST.casa || st === EST.aCaminho || st === EST.embarcado || st === EST.apoio) continue;
        const sd = sim.seed[i];
        const shirt = sd > 0.93 ? corPublico(sd) : sd > 0.5 ? CAMISETA.oficial : CAMISETA.oficial2;
        if (st === EST.arena) {
          if (!arenaLVisivel) continue;
          const k = sim.slot[i] >= 540 ? sim.slot[i] + 1 : sim.slot[i]; // a vaga 540 é do jogador
          const sl = this.slotsLargada[k % this.slotsLargada.length];
          const ar = this.arenas.largada;
          let ps = pose;
          // na largada, quem ainda espera a vez vai andando devagar para o pórtico
          if (t >= tLargada(this.estado.c)) ps = POSE.torcer;
          m.add(sl[0], sl[1], sl[2], Math.atan2(ar.uy, ar.ux), sd, shirt, tt * 3 + sd * 20, 0.4, ps, 0);
          continue;
        }
        if (st === EST.chegou) {
          if (this.slotCheg[i] < 0) { if (this.nCheg === 3) this.nCheg++; this.slotCheg[i] = this.nCheg++; } // vaga 3 é do jogador
          if (!arenaCVisivel) continue;
          const sl = this.slotsChegada[this.slotCheg[i] % this.slotsChegada.length];
          const ar = this.arenas.chegada;
          const since = (t - sim.tChegada[i]) / 1000;
          if (since >= 0 && since < 40 && !sim.viaApoio[i]) {
            // caminhando da linha de chegada até a área de chegada
            R.ponto(this.L - 2, 0, this.tmp);
            const f = since / 40, e2 = f * f * (3 - 2 * f);
            const x = this.tmp.x + (sl[0] - this.tmp.x) * e2, y = this.tmp.y + (sl[1] - this.tmp.y) * e2;
            m.add(x, y, this.cena.ground(x, y), Math.atan2(sl[1] - this.tmp.y, sl[0] - this.tmp.x), sd, shirt, tt * 6 + sd * 40, 0.4, POSE.andar, 0);
            continue;
          }
          const pc = this.cer.ativa(t, 'encerramento') ? pose : (sd < 0.3 ? POSE.sentar : sd < 0.4 ? POSE.beber : POSE.parado);
          m.add(sl[0], sl[1], sl[2], Math.atan2(ar.uy, ar.ux), sd, shirt, tt * 3 + sd * 20, 0.4, pc, 0);
          continue;
        }
        const s = sim.s[i];
        R.ponto(s, 0, this.tmp);
        if (!near(this.tmp.x, this.tmp.y)) continue;
        if (st === EST.andando) {
          const lat = this.latDe(i, s);
          R.ponto(s, lat, this.tmp);
          let x = this.tmp.x, y = this.tmp.y, ang = Math.atan2(this.tmp.dy, this.tmp.dx);
          const since = (t - sim.tPartida[i]) / 1000;
          if (since < 45 && arenaLVisivel) {
            // saindo da arena para a linha de largada
            const kk = sim.slot[i] >= 540 ? sim.slot[i] + 1 : sim.slot[i];
            const sl = this.slotsLargada[kk % this.slotsLargada.length];
            const f = Math.max(0, since) / 45, e2 = f * f * (3 - 2 * f);
            x = sl[0] + (x - sl[0]) * e2; y = sl[1] + (y - sl[1]) * e2;
            if (f < 0.6) ang = Math.atan2(this.tmp.y - sl[1], this.tmp.x - sl[0]);
          }
          const z = this.cena.ground(x, y);
          const ph = k > 2 ? tt * 6.5 + sd * 40 : (s / 0.78) * Math.PI;
          m.add(x, y, z, ang, sd, shirt, ph, ampW, POSE.andar, 0);
        } else if (st === EST.descanso) {
          const [a] = R.faixa(s);
          R.ponto(s, a - 1.5 - sd * 2, this.tmp);
          const z = this.cena.ground(this.tmp.x, this.tmp.y);
          const ang = Math.atan2(this.tmp.dy, this.tmp.dx) + Math.PI * (sd < 0.5 ? -0.5 : 0.3);
          m.add(this.tmp.x, this.tmp.y, z, ang, sd, shirt, tt * 2 + sd * 9, 0.4, sd < 0.45 ? POSE.sentar : sd < 0.7 ? POSE.beber : POSE.alongar, 0);
        } else if (st === EST.aguardando) {
          const [a] = R.faixa(s);
          R.ponto(s, a - 0.8, this.tmp);
          const z = this.cena.ground(this.tmp.x, this.tmp.y);
          m.add(this.tmp.x, this.tmp.y, z, Math.atan2(this.tmp.dy, this.tmp.dx) - Math.PI / 2, sd, shirt, tt, 0.3, POSE.sentar, 0);
        }
      }
    }
    // voluntários nas tendas próximas (2 por tenda, atrás da mesa)
    const tend = this.est.tendas;
    for (const it of tend.near) {
      for (const off of [-0.6, 0.6]) {
        const c = Math.cos(it.ang), s = Math.sin(it.ang);
        // local (-0.2, off) -> mapa: +X local = (c, s); -Z local (esquerda) = (-s, c)
        const x = it.x + c * 0.25 + s * off, y = it.y + s * 0.25 - c * off;
        const sd = ((it.id * 7 + (off > 0 ? 3 : 0)) % 97) / 97;
        const shirt = it.kind === 2 ? CAMISETA.saude : CAMISETA.voluntario;
        const ps = Math.sin(tt * 0.3 + sd * 20) > 0.8 ? POSE.acenar : POSE.parado;
        m.add(x, y, this.cena.ground(x, y), it.ang, sd, shirt, tt * 2 + sd * 10, 0.4, ps, 0);
      }
    }
    // público nos funis e paradas: torce quando há caminhantes por perto
    const fase = this.estado.fase(t);
    const animado = fase === 'abertura' || fase === 'caminhada' || fase === 'encerramento';
    for (const p of this.publico) {
      if (!near(p.x, p.y)) continue;
      const ps = animado ? (Math.sin(tt * 0.5 + p.seed * 30) > 0 ? POSE.torcer : POSE.aplaudir) : POSE.parado;
      m.add(p.x, p.y, p.z, p.ang, p.seed, corPublico(p.seed), tt * 2.5 + p.seed * 10, 0.4, ps, 0);
    }
    // apresentador(a) e pódio
    this.palco(t, tt);
    // jogador
    const j = this.jogador;
    if (j && j.visivel) m.add(j.x, j.y, j.z, j.ang, 0.4242, CAMISETA.jogador, j.ph, j.amp, j.pose, 0);
    m.end();
    this.onibus(t);
  }

  palco(t, tt) {
    const m = this.mult;
    for (const [nome, st] of [['largada', this.est.palcoLargada], ['chegada', this.est.palcoChegada]]) {
      if (!st) continue;
      const tipo = nome === 'largada' ? 'abertura' : 'encerramento';
      const at = this.cer.ativa(t, tipo);
      if (!at) continue;
      const v = this.est.stageWorld(st, new THREE.Vector3(3.4, 1.3, -4.6));
      const ang = st.rotation.y;
      m.add(v.x, -v.z, v.y, ang, 0.777, CAMISETA.apresentador, tt * 3, 0.4, Math.sin(tt * 0.7) > 0.3 ? POSE.acenar : POSE.parado, 0);
      if (tipo === 'encerramento' && this.cer.podioAtivo(t) && this.est.podioTopos) {
        const top = this.cer.top3();
        top.forEach((r, k) => {
          const pv = this.est.stageWorld(st, this.est.podioTopos[k]);
          const shirt = r.jogador ? CAMISETA.jogador : CAMISETA.oficial;
          m.add(pv.x, -pv.z, pv.y, ang, r.seed ?? 0.3 + k * 0.2, shirt, tt * 3 + k, 0.4, POSE.torcer, 0);
        });
      }
    }
  }

  onibus(t) {
    const sim = this.sim;
    const list = [];
    const R = this.rota;
    if (sim.pronta) {
      for (const b of sim.apoio) {
        const w = R.largura(b.s);
        const p = R.ponto(Math.min(this.L - 5, Math.max(5, b.s)), -(w / 2 - 1.8), this.tmp);
        let ang = Math.atan2(p.dy, p.dx);
        if (b.estado === 3) ang += Math.PI;
        list.push({ kind: 'apoio', x: p.x, y: p.y, ang });
      }
      if (sim.vassoura.ativo) {
        const p = R.ponto(Math.max(5, sim.vassoura.s - 25), 0, this.tmp);
        list.push({ kind: 'apoio', x: p.x, y: p.y, ang: Math.atan2(p.dy, p.dx) });
      }
      // ônibus de volta: viajando pela rota do ônibus (Via Dutra) ou em fila de embarque no início dela,
      // ao lado do Center Vale
      const B = this.onibusRota;
      const viagem = (B.L / 13.9) * 1000;
      const lay = (15 * MIN) / viagem; // manobra em Taubaté
      const ocupado = new Set();
      for (const v of sim.viagens) {
        const f = (t - v.t0) / viagem;
        if (f < 0 || f > 2 + lay) continue;
        ocupado.add(v.bus);
        if (f > 1 && f < 1 + lay) continue;
        const ida = f <= 1;
        const sb = ida ? f * B.L : (2 + lay - f) * B.L;
        const p = B.ponto(Math.min(B.L - 1, Math.max(1, sb)), ida ? 2 : -2, this.tmp2);
        list.push({ kind: 'volta', x: p.x, y: p.y, ang: Math.atan2(p.dy, p.dx) + (ida ? 0 : Math.PI) });
      }
      const fase = this.estado.fase(t);
      if (fase === 'caminhada' || fase === 'encerramento' || fase === 'volta') {
        let k = 0;
        for (const b of sim.volta) {
          if (ocupado.has(b.k)) continue;
          if (k >= 14) break;
          const p = B.ponto(12 + k * 14.5, 3.2, this.tmp);
          list.push({ kind: 'volta', x: p.x, y: p.y, ang: Math.atan2(p.dy, p.dx) });
          k++;
        }
      }
    }
    if (this.extraOnibus) list.push(...this.extraOnibus);
    this.est.onibus.set(list);
  }
}
