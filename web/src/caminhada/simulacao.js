// Simulação da grande caminhada: cada inscrito é um agente (velocidade pelo preparo e idade, cansaço ao
// longo dos 50 km, calor pela hora do dia, descanso nas paradas). A desistência segue um "orçamento de
// risco" individual, que cresce mais rápido com pouca água/alimento/medicação na rota. Ônibus de apoio
// por trecho recolhem quem para, o ônibus vassoura acompanha o tempo limite e os ônibus de volta levam
// todos para Taubaté. Determinística (mesma semente => mesmo resultado), então pode ser refeita do zero.
import { rng } from './inscricoes.js';
import { tLargada, tEncerramento, tLimite, tVolta, tConcentracao, tEmbarque } from './estado.js';
import { horasDoDia } from './relogio.js';

export const EST = { aCaminho: 0, arena: 1, andando: 2, descanso: 3, aguardando: 4, apoio: 5, chegou: 6, embarcado: 7, casa: 8, ausente: 9 };
const MIN = 60e3, H = 3600e3;

// temperatura típica de verão no Vale do Paraíba ao longo do dia (°C)
export const temperatura = (h) => 19.5 + 11 * Math.max(0, Math.sin(Math.PI * (h - 7.5) / 14));

// posição do ônibus vassoura num instante: sai 20 min depois da largada e chega ao Center Vale no tempo limite
export function vassouraEm(c, L, t) {
  const L0 = tLargada(c), lim = tLimite(c);
  const ativo = t > L0 + 20 * MIN && t < lim + 30 * MIN;
  return { ativo, s: ativo ? Math.min(L, (L * (t - L0 - 20 * MIN)) / (lim - L0 - 20 * MIN)) : 0 };
}

export class Simulacao {
  constructor(estado, dados) {
    this.estado = estado;
    this.rota = dados.rota;
    this.bus = dados.onibus;
    this.L = dados.rota.L;
    this.paradas = dados.rota.paradas.filter((p) => p.tipo === 'parada');
    this.pronta = false;
    this.t = 0;
    this.feedQ = [];
  }

  // ---------------------------------------------------------------- preparação (dia da caminhada)
  preparar() {
    const e = this.estado, c = e.c;
    const regs = e.ativas().filter((r) => !r.jogador);
    const n = regs.length;
    this.n = n;
    this.regs = regs;
    const R = rng(e.d.semente * 31 + 5);
    this.s = new Float64Array(n);
    this.lat = new Float32Array(n);
    this.v0 = new Float32Array(n);
    this.est = new Uint8Array(n);
    this.tArena = new Float64Array(n);
    this.tPartida = new Float64Array(n);
    this.tChegada = new Float64Array(n).fill(NaN);
    this.tFim = new Float64Array(n);       // fim do descanso / saída por conta própria
    this.paradaIdx = new Uint8Array(n);    // próxima parada a atingir
    this.risco = new Float32Array(n);      // risco acumulado
    this.limiar = new Float32Array(n);     // orçamento individual
    this.descanso = new Float32Array(n);   // minutos por parada
    this.proprio = new Uint8Array(n);      // volta por conta própria
    this.viaApoio = new Uint8Array(n);     // chegou de ônibus (apoio/vassoura)
    this.onibus = new Int16Array(n).fill(-1);
    this.seed = new Float32Array(n);
    this.slot = new Uint16Array(n);
    this.preparo = new Float32Array(n);
    const L0 = tLargada(c), conc = tConcentracao(c);
    const ordem = [];
    for (let i = 0; i < n; i++) {
      const r = regs[i];
      const p = r.preparo ?? 0.5;
      this.preparo[i] = p;
      this.seed[i] = (r.semente ?? R()) * 0.999 + 0.0005;
      // não comparecimento (~6%)
      if ((r.falta ?? 1) < 0.06) { this.est[i] = EST.ausente; continue; }
      const kmh = 4.25 + 1.9 * p - 0.014 * Math.max(0, r.idade - 45) + (R() - 0.5) * 0.6;
      this.v0[i] = Math.max(3.4, kmh) / 3.6;
      this.lat[i] = R();
      this.tArena[i] = conc + Math.pow(R(), 0.7) * (L0 - 15 * MIN - conc);
      this.limiar[i] = -Math.log(1 - R() * 0.999999);
      this.descanso[i] = 4 + 16 * (1 - p) * R() + 3 * R();
      this.proprio[i] = R() * 100 < c.logistica.proprios ? 1 : 0;
      ordem.push(i);
      this.est[i] = EST.aCaminho;
    }
    // ordem de largada: os mais rápidos na frente (com mistura); ~12 pessoas por segundo no pórtico
    ordem.sort((a, b) => this.v0[b] + (this.seed[b] - 0.5) * 0.25 - (this.v0[a] + (this.seed[a] - 0.5) * 0.25));
    ordem.forEach((i, k) => { this.tPartida[i] = L0 + (k / 12) * 1000; this.slot[i] = k; });
    this.presentes = ordem.length;
    // ônibus de apoio: um por trecho
    const nb = Math.max(0, c.logistica.apoio | 0);
    this.apoio = Array.from({ length: nb }, (_, k) => {
      const base = (k + 0.5) * (this.L / Math.max(1, nb));
      return { k, base, s: base, estado: 0, alvo: 0, carga: [], cap: 40, ini: (k * this.L) / nb, fim: ((k + 1) * this.L) / nb };
    });
    this.vassoura = { s: 0, ativo: false };
    // ônibus de volta
    this.frota = this.frotaRecomendada();
    const F = c.logistica.voltaFrota > 0 ? c.logistica.voltaFrota : this.frota.recomendada;
    this.volta = Array.from({ length: F }, (_, k) => ({ k, livreEm: 0, viagem: null }));
    this.viagens = [];
    this.proxPartida = tVolta(c, 'voltaPrimeira');
    this.fila = [];
    this.t = conc - 1;
    this.pronta = true;
    this.cont = null;
    this.stats();
    return this;
  }

  // frota sugerida: pico de pessoas esperando por partida / capacidade, considerando o tempo de ida e volta
  frotaRecomendada() {
    const c = this.estado.c;
    const pres = this.presentes ?? Math.round(this.estado.ativasN * 0.94);
    const precisa = Math.round(pres * (1 - c.logistica.proprios / 100));
    const viagemMin = Math.round(this.bus.L / 13.9 / 60);       // ~50 km/h
    const ciclo = 2 * viagemMin + 15;
    const janela = Math.max(60, (tVolta(c, 'voltaUltima') - tVolta(c, 'voltaPrimeira')) / MIN);
    const viagensPorOnibus = Math.max(1, Math.floor(janela / ciclo) + 1);
    const partidas = Math.max(1, Math.floor(janela / c.logistica.voltaIntervalo) + 1);
    const porPartida = Math.ceil(precisa / partidas);
    const onibusPorPartida = Math.ceil(porPartida / c.logistica.capacidade);
    // no embarque da cerimônia de encerramento muita gente sai de uma vez (~55% de quem volta de ônibus)
    const pico = Math.ceil((0.55 * precisa) / c.logistica.capacidade);
    const recomendada = Math.max(2, pico, Math.ceil(precisa / (c.logistica.capacidade * viagensPorOnibus)),
      Math.min(onibusPorPartida * Math.ceil(ciclo / c.logistica.voltaIntervalo), 999));
    return { recomendada, precisa, viagemMin, ciclo, viagensPorOnibus, partidas };
  }

  // fatores de cobertura dos pontos de apoio (1 = planejamento original de 200/185/140)
  cobertura() {
    const lg = this.estado.c.logistica, L = this.L;
    const f = (n, ref) => (n > 0 ? Math.max(0.55, (L / n) / ref) : 6);
    const fw = f(lg.agua, 253), ff = f(lg.alimento, 273), fm = f(lg.medicacao, 361);
    return { fw, ff, fm, total: Math.pow(fw, 0.8) * Math.pow(ff, 0.45) * Math.pow(fm, 0.5) };
  }

  // ---------------------------------------------------------------- passo
  avancar(t1) {
    if (!this.pronta) return;
    let guard = 0;
    while (this.t < t1 && guard++ < 4000) {
      const dt = Math.min(t1 - this.t, this.passo(this.t));
      this.step(this.t, dt);
      this.t += dt;
    }
  }

  passo(t) {
    const c = this.estado.c;
    const L0 = tLargada(c);
    if (t < tConcentracao(c) || t > tVolta(c, 'voltaUltima') + 8 * H) return 600e3;
    if (t >= L0 - 2 * MIN && t < L0 + 10 * MIN) return 2000; // largada: passo fino (fila no pórtico)
    return 15000;
  }

  step(t, dtMs) {
    const c = this.estado.c;
    const dt = dtMs / 1000;
    const L0 = tLargada(c), lim = tLimite(c), L = this.L;
    const h = horasDoDia(t);
    const T = temperatura(h);
    const calor = 1 - 0.012 * Math.max(0, T - 25);
    const cob = this.cobertura().total;
    const lambda0 = 7.5e-7 * cob * (1 + 0.08 * Math.max(0, T - 26));
    // ônibus vassoura: começa 20 min depois da largada e chega no tempo limite
    const v = this.vassoura;
    const vv = vassouraEm(c, L, t);
    v.ativo = vv.ativo;
    v.s = vv.s;
    for (let i = 0; i < this.n; i++) {
      const st = this.est[i];
      if (st === EST.ausente || st === EST.casa) continue;
      if (st === EST.aCaminho) { if (t >= this.tArena[i]) this.est[i] = EST.arena; else continue; }
      if (this.est[i] === EST.arena) {
        if (t + dtMs >= this.tPartida[i]) { this.est[i] = EST.andando; this.s[i] = 0; }
        continue;
      }
      if (st === EST.andando) {
        const s = this.s[i], p = this.preparo[i];
        const fad = 1 - 0.22 * Math.pow(s / L, 1.5) * (1.2 - p);
        const fila = s < 1500 ? 0.62 + 0.38 * (s / 1500) : 1;
        const ds = this.v0[i] * fad * calor * fila * dt;
        let ns = s + ds;
        // risco de passar mal (aumenta com o cansaço, calor e pouca cobertura)
        this.risco[i] += lambda0 * (1 + 3 * (1 - p) * (1 - p)) * (0.4 + 1.2 * s / L) * ds;
        if (this.risco[i] > this.limiar[i]) {
          this.est[i] = EST.aguardando;
          this.s[i] = ns;
          this.tFim[i] = t;
          this.evento('desist', i, t);
          continue;
        }
        // paradas oficiais: descanso
        const pk = this.paradaIdx[i];
        if (pk < this.paradas.length && ns >= this.paradas[pk].s) {
          ns = this.paradas[pk].s + 8 + this.seed[i] * 30;
          this.paradaIdx[i] = pk + 1;
          this.est[i] = EST.descanso;
          const extra = this.paradas[pk].id === 'cacapava' ? 12 : 0;
          this.tFim[i] = t + (this.descanso[i] + extra) * MIN;
        }
        if (ns >= L) {
          this.s[i] = L;
          this.chegar(i, t + dtMs * Math.min(1, (L - s) / Math.max(ds, 1e-6)), false);
          continue;
        }
        this.s[i] = ns;
        if (v.ativo && ns < v.s - 30) this.recolher(i, t, true);
        continue;
      }
      if (st === EST.descanso) {
        if (t >= this.tFim[i]) this.est[i] = EST.andando;
        else if (v.ativo && this.s[i] < v.s - 30) this.recolher(i, t, true);
        continue;
      }
      if (st === EST.aguardando) {
        if (v.ativo && this.s[i] < v.s) this.recolher(i, t, true);
        continue;
      }
      if (st === EST.apoio) {
        if (this.onibus[i] === -2) { // no ônibus vassoura
          this.s[i] = v.s;
          if (!v.ativo || v.s >= L) this.chegar(i, t, true);
        }
        continue;
      }
      if (st === EST.chegou) {
        if (this.proprio[i] && t >= this.tFim[i]) this.est[i] = EST.casa;
        continue;
      }
    }
    this.stepApoio(t, dt);
    this.stepVolta(t);
  }

  chegar(i, t, viaOnibus) {
    this.est[i] = EST.chegou;
    this.tChegada[i] = t;
    this.viaApoio[i] = viaOnibus ? 1 : 0;
    this.onibus[i] = -1;
    this.s[i] = this.L;
    this.tFim[i] = t + (20 + this.seed[i] * 70) * MIN;
    if (!this.proprio[i]) this.fila.push(i);
    if (!viaOnibus) this.evento('chegada', i, t);
  }

  recolher(i, t, vassoura) {
    this.est[i] = EST.apoio;
    this.onibus[i] = vassoura ? -2 : this.onibus[i];
    if (vassoura) this.evento('vassoura', i, t);
  }

  stepApoio(t, dt) {
    const L = this.L;
    for (const b of this.apoio) {
      if (b.estado === 0) {
        // espera no ponto-base; vai buscar quem está aguardando no trecho
        let alvo = -1, bd = Infinity;
        for (let i = 0; i < this.n; i++) {
          if (this.est[i] !== EST.aguardando || this.onibus[i] >= 0) continue;
          const s = this.s[i];
          if (s < b.ini || s >= b.fim) continue;
          const d = Math.abs(s - b.s);
          if (d < bd) { bd = d; alvo = s; }
        }
        if (alvo >= 0) { b.estado = 1; b.alvo = alvo; }
      } else if (b.estado === 1) {
        const dir = Math.sign(b.alvo - b.s);
        b.s += dir * Math.min(Math.abs(b.alvo - b.s), 8.3 * dt);
        if (Math.abs(b.alvo - b.s) < 1) {
          for (let i = 0; i < this.n && b.carga.length < b.cap; i++) {
            if (this.est[i] === EST.aguardando && Math.abs(this.s[i] - b.s) < 250) {
              this.est[i] = EST.apoio; this.onibus[i] = b.k; b.carga.push(i);
            }
          }
          // mais alguém aguardando à frente, no mesmo trecho?
          let prox = -1;
          if (b.carga.length < b.cap) {
            for (let i = 0; i < this.n; i++) {
              if (this.est[i] === EST.aguardando && this.s[i] > b.s && this.s[i] < b.fim && (prox < 0 || this.s[i] < prox)) prox = this.s[i];
            }
          }
          if (prox >= 0) b.alvo = prox; else b.estado = 2;
        }
      } else if (b.estado === 2) {
        b.s = Math.min(L, b.s + 12 * dt);
        for (const i of b.carga) this.s[i] = b.s;
        if (b.s >= L) {
          for (const i of b.carga) this.chegar(i, t, true);
          if (b.carga.length) this.evento('apoioChegou', b.carga.length, t);
          b.carga = [];
          b.estado = 3;
        }
      } else if (b.estado === 3) {
        b.s = Math.max(b.base, b.s - 14 * dt);
        if (b.s <= b.base + 1) b.estado = 0;
      }
    }
  }

  stepVolta(t) {
    const c = this.estado.c;
    const lg = c.logistica;
    const enc0 = tEncerramento(c);
    const embarque = tEmbarque(c);
    const viagem = (this.bus.L / 13.9) * 1000;
    // viagens em andamento
    for (const v of this.viagens) {
      if (!v.chegou && t >= v.t0 + viagem) {
        v.chegou = true;
        for (const i of v.pass) this.est[i] = EST.casa;
        this.evento('voltaChegou', v, t);
      }
    }
    if (t < this.proxPartida) return;
    // durante a cerimônia de encerramento as partidas esperam o momento do embarque
    if (t >= enc0 && t < embarque) { this.proxPartida = embarque; return; }
    const ultima = tVolta(c, 'voltaUltima');
    const caminhadaAcabou = t > tLimite(c) + 20 * MIN;
    // remove da fila quem já foi embora por conta própria
    this.fila = this.fila.filter((i) => this.est[i] === EST.chegou);
    const prontos = this.fila.filter((i) => t - this.tChegada[i] > 10 * MIN);
    if (prontos.length) {
      // quantos ônibus livres? cada um leva "capacidade" pessoas
      const livres = this.volta.filter((b) => b.livreEm <= t);
      let saiu = 0;
      for (const b of livres) {
        if (!prontos.length) break;
        const pass = prontos.splice(0, lg.capacidade);
        for (const i of pass) { this.est[i] = EST.embarcado; this.onibus[i] = 1000 + b.k; }
        const vg = { bus: b.k, t0: t, pass, chegou: false };
        this.viagens.push(vg);
        b.livreEm = t + 2 * viagem + 15 * MIN;
        saiu += pass.length;
        this.evento('voltaPartiu', vg, t);
      }
      this.fila = this.fila.filter((i) => this.est[i] === EST.chegou);
      if (prontos.length && !livres.length) this.evento('semOnibus', prontos.length, t);
      else if (prontos.length) this.evento('filaVolta', prontos.length, t);
    }
    // próxima partida: no intervalo; depois da última, só se ainda houver gente (viagens extras)
    const prox = this.proxPartida + lg.voltaIntervalo * MIN;
    if (prox <= ultima || this.fila.length || !caminhadaAcabou) this.proxPartida = prox;
    else this.proxPartida = Infinity;
  }

  evento(tipo, x, t) { this.feedQ.push({ tipo, x, t, s: typeof x === 'number' && x < this.n ? this.s[x] : 0 }); }

  // ---------------------------------------------------------------- consultas
  stats() {
    const k = new Array(10).fill(0);
    if (this.pronta) for (let i = 0; i < this.n; i++) k[this.est[i]]++;
    const sec = new Array(Math.ceil(this.L / 5000)).fill(0);
    let lider = -1, ls = -1;
    if (this.pronta) {
      for (let i = 0; i < this.n; i++) {
        const st = this.est[i];
        if (st === EST.andando || st === EST.descanso || st === EST.aguardando) {
          sec[Math.min(sec.length - 1, Math.floor(this.s[i] / 5000))]++;
          if (st !== EST.aguardando && this.s[i] > ls) { ls = this.s[i]; lider = i; }
        }
      }
    }
    let apoioChegou = 0, aPe = 0;
    if (this.pronta) for (let i = 0; i < this.n; i++) if (!isNaN(this.tChegada[i])) { if (this.viaApoio[i]) apoioChegou++; else aPe++; }
    const xj = this.extraChegada?.(); // o jogador não é simulado aqui, mas conta nas chegadas (como no ranking)
    if (xj === 'aPe') aPe++; else if (xj === 'apoio') apoioChegou++;
    this.cont = { porEstado: k, trechos: sec, lider, liderS: ls, apoioChegou, aPe, presentes: this.presentes ?? 0,
      emCasa: k[EST.casa], noOnibusVolta: k[EST.embarcado], esperandoVolta: this.fila ? this.fila.length : 0 };
    return this.cont;
  }

  // chegadas a pé, da mais rápida para a mais lenta (tempo líquido: da passagem pelo pórtico à chegada)
  resultados(extra = null) {
    const out = [];
    if (this.pronta) {
      for (let i = 0; i < this.n; i++) {
        if (isNaN(this.tChegada[i]) || this.viaApoio[i]) continue;
        const r = this.regs[i];
        out.push({ i, id: r.id, peito: r.peito, nome: r.nome, idade: r.idade, bairro: r.bairro, tempo: this.tChegada[i] - this.tPartida[i], chegada: this.tChegada[i] });
      }
    }
    if (extra) out.push(extra);
    out.sort((a, b) => a.tempo - b.tempo);
    out.forEach((r, k) => { r.pos = k + 1; });
    return out;
  }

  // homenagens do encerramento: mais velho e mais jovem a completar a pé
  homenageados() {
    const res = this.resultados();
    if (!res.length) return null;
    let velho = res[0], novo = res[0];
    for (const r of res) { if (r.idade > velho.idade) velho = r; if (r.idade < novo.idade) novo = r; }
    return { velho, novo };
  }

  // fim estimado da operação de volta (último ônibus chega a Taubaté)
  fimVolta() {
    if (!this.pronta) return null;
    if (this.fila.length || this.proxPartida !== Infinity) return null;
    const viagem = (this.bus.L / 13.9) * 1000;
    return Math.max(0, ...this.viagens.map((v) => v.t0 + viagem));
  }

  posicaoVolta(v, t) {
    const viagem = (this.bus.L / 13.9) * 1000;
    const f = (t - v.t0) / viagem;
    return f;
  }
}
