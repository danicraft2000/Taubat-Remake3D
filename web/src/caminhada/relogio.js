// Relógio do jogo no fuso de Taubaté (UTC-3 fixo: o Brasil não tem horário de verão desde 2019) e
// formatação de datas/durações em português.
export const TZ = -3;
const H = 3600e3, D = 24 * H;

export const VELOCIDADES = [
  { id: 'pausa', k: 0, rot: '⏸', nome: 'Pausado' },
  { id: '1x', k: 1, rot: '1×', nome: 'Tempo real' },
  { id: 'min', k: 60, rot: '1 min/s', nome: '1 minuto por segundo' },
  { id: '10min', k: 600, rot: '10 min/s', nome: '10 minutos por segundo' },
  { id: 'hora', k: 3600, rot: '1 h/s', nome: '1 hora por segundo' },
  { id: 'dia', k: 86400, rot: '1 dia/s', nome: '1 dia por segundo' },
];

export function partes(ms) {
  const d = new Date(ms + TZ * H);
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate(), hora: d.getUTCHours(), min: d.getUTCMinutes(),
    seg: d.getUTCSeconds(), dow: d.getUTCDay() };
}

export const deLocal = (ano, mes, dia, h = 0, m = 0) => Date.UTC(ano, mes - 1, dia, h - TZ, m);
export const inicioDoDia = (ms) => { const p = partes(ms); return deLocal(p.ano, p.mes, p.dia); };
export const horasDoDia = (ms) => (ms - inicioDoDia(ms)) / H;
export function diaDoAno(ms) {
  const p = partes(ms);
  return Math.floor((Date.UTC(p.ano, p.mes - 1, p.dia) - Date.UTC(p.ano, 0, 0)) / D);
}

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_LONGOS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const p2 = (n) => String(n).padStart(2, '0');

export const fmtHora = (ms) => { const p = partes(ms); return `${p2(p.hora)}:${p2(p.min)}`; };
export const fmtHoraSeg = (ms) => { const p = partes(ms); return `${p2(p.hora)}:${p2(p.min)}:${p2(p.seg)}`; };
export const fmtData = (ms) => { const p = partes(ms); return `${DIAS[p.dow]}, ${p2(p.dia)}/${p2(p.mes)}/${p.ano}`; };
export const fmtDataCurta = (ms) => { const p = partes(ms); return `${p2(p.dia)}/${p2(p.mes)}`; };
export const fmtDataLonga = (ms) => { const p = partes(ms); return `${DIAS_LONGOS[p.dow]}, ${p.dia} de ${MESES[p.mes - 1]}. de ${p.ano}`; };
export const fmtDataHora = (ms) => `${fmtData(ms)} · ${fmtHora(ms)}`;
export const diaSemana = (ms) => DIAS_LONGOS[partes(ms).dow];

// duração legível: "3 d 4 h", "2 h 05 min", "12 min", "40 s"
export function fmtDur(ms, { seg = false } = {}) {
  const neg = ms < 0;
  ms = Math.abs(ms);
  let out;
  if (ms >= 2 * D) out = `${Math.floor(ms / D)} d ${Math.floor((ms % D) / H)} h`;
  else if (ms >= H) out = `${Math.floor(ms / H)} h ${p2(Math.floor((ms % H) / 60e3))} min`;
  else if (ms >= 60e3 || !seg) out = `${Math.floor(ms / 60e3)} min`;
  else out = `${Math.floor(ms / 1000)} s`;
  return neg ? `-${out}` : out;
}

// tempo de prova "h:mm:ss"
export function fmtTempo(ms) {
  if (ms == null || !isFinite(ms)) return '—';
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 3600)}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`;
}

// campos <input type="date"> / <input type="time">
export const paraInputData = (ms) => { const p = partes(ms); return `${p.ano}-${p2(p.mes)}-${p2(p.dia)}`; };
export const paraInputHora = (ms) => fmtHora(ms);
export function deInput(data, hora = '00:00') {
  const [a, m, d] = data.split('-').map(Number);
  const [h, mi] = (hora || '00:00').split(':').map(Number);
  if (!a || !m || !d) return NaN;
  return deLocal(a, m, d, h || 0, mi || 0);
}

export class Relogio {
  constructor(t, vel = '1x') {
    this.t = t;
    this.setVel(vel);
    this.ouvintes = [];
  }

  setVel(id) {
    const v = VELOCIDADES.find((x) => x.id === id) || VELOCIDADES[1];
    this.vel = v.id;
    this.k = v.k;
  }

  // avança pelo tempo real decorrido; "limite" para em marcos (ex.: largada) sem pular por cima
  tick(dtReal, limite = Infinity) {
    const t0 = this.t;
    this.t = Math.min(this.t + dtReal * 1000 * this.k, Math.max(limite, t0));
    return this.t - t0;
  }

  pular(t) { if (t > this.t) this.t = t; }
}
