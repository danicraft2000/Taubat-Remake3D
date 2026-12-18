// Gráficos de barras em SVG para o Painel do Dono: uma série (sem legenda), barras finas com a ponta de
// dados arredondada, grade discreta, dica ao passar o mouse ou focar pelo teclado, e a mesma informação
// em tabela (botão "Tabela").
import { h, nf } from './base.js';

const NS = 'http://www.w3.org/2000/svg';
const S = (tag, attrs = {}) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
// "Tabela" ligada continua ligada quando o painel ao vivo redesenha (a cada segundo)
const modoSalvo = new Map();
export const TEMA = { fundo: '#191919', serie: '#338ced', serieHover: '#5aa2f0', texto: '#efefef', texto2: '#9c9c9c', grade: '#303030', base: '#474747' };

function passoBonito(max, n = 4) {
  if (max <= 0) return 1;
  const bruto = max / n;
  const p = Math.pow(10, Math.floor(Math.log10(bruto)));
  const f = bruto / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

// caminho de barra com a ponta de dados arredondada (4 px), presa à linha de base
function barraV(x, y, w, h0, r = 4) {
  const rr = Math.min(r, w / 2, h0);
  const yb = y + h0;
  return `M${x},${yb}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${yb}Z`;
}
function barraH(x, y, w, h0, r = 4) {
  const rr = Math.min(r, h0 / 2, w);
  const xe = x + w;
  return `M${x},${y}H${xe - rr}Q${xe},${y} ${xe},${y + rr}V${y + h0 - rr}Q${xe},${y + h0} ${xe - rr},${y + h0}H${x}Z`;
}

// dados: [{rot, val, dica?}]; orient 'v' (colunas) ou 'h' (barras deitadas)
export function grafico(container, { titulo, desc = '', dados, orient = 'v', fmt = (v) => nf(v), unidade = '', altura = 170, rotuloCada = 0, destaqueMax = true }) {
  const wrap = h('figure.grafico', { 'aria-label': titulo });
  const topo = h('figcaption', null, h('strong', null, titulo), desc ? h('span', null, desc) : null);
  let modoTabela = !!modoSalvo.get(titulo);
  const btn = h('button.btn-mini', { type: 'button', 'aria-pressed': String(modoTabela), title: 'Ver os mesmos dados em tabela' }, modoTabela ? 'Gráfico' : 'Tabela');
  topo.append(btn);
  const area = h('div.grafico-area');
  const dica = h('div.grafico-dica', { role: 'tooltip' });
  wrap.append(topo, area);
  container.append(wrap);
  const tabela = () => h('table.tabela-dados', null,
    h('thead', null, h('tr', null, h('th', null, orient === 'v' ? 'Período' : 'Item'), h('th', { class: 'num' }, unidade || 'Valor'))),
    h('tbody', null, dados.map((d) => h('tr', null, h('td', null, d.rot), h('td', { class: 'num' }, fmt(d.val))))));
  const desenhar = () => {
    area.innerHTML = '';
    if (modoTabela) { area.append(tabela()); return; }
    if (!dados.length) { area.append(h('p.vazio', null, 'Sem dados ainda.')); return; }
    const W = Math.max(260, area.clientWidth || container.clientWidth || 360);
    const max = Math.max(1, ...dados.map((d) => d.val));
    const passo = passoBonito(max);
    const topoEixo = Math.ceil(max / passo) * passo;
    const svg = S('svg', { width: W, height: orient === 'v' ? altura : dados.length * 22 + 24, role: 'img', 'aria-label': `${titulo}. ${dados.length} itens; maior valor ${fmt(max)}.` });
    svg.style.background = TEMA.fundo;
    const mostrar = (d, x, y) => {
      dica.textContent = '';
      dica.append(...[h('strong', null, d.rot), h('span', null, `${fmt(d.val)}${unidade ? ` ${unidade}` : ''}`), d.dica ? h('small', null, d.dica) : null].filter(Boolean));
      dica.style.display = 'block';
      const bw = area.clientWidth;
      dica.style.left = `${Math.min(Math.max(4, x - 70), bw - 150)}px`;
      dica.style.top = `${Math.max(0, y - 58)}px`;
    };
    const esconder = () => { dica.style.display = 'none'; };
    const iMax = dados.reduce((b, d, i) => (d.val > dados[b].val ? i : b), 0);
    if (orient === 'v') {
      const ml = 38, mr = 8, mt = 14, mb = 24;
      const pw = W - ml - mr, ph = altura - mt - mb;
      const yOf = (v) => mt + ph - (v / topoEixo) * ph;
      for (let v = 0; v <= topoEixo + 1e-9; v += passo) {
        const y = yOf(v);
        svg.append(S('line', { x1: ml, x2: W - mr, y1: y, y2: y, stroke: v === 0 ? TEMA.base : TEMA.grade, 'stroke-width': 1 }));
        const tx = S('text', { x: ml - 6, y: y + 4, 'text-anchor': 'end', fill: TEMA.texto2, 'font-size': 11 });
        tx.textContent = nf(v, passo < 1 ? 1 : 0);
        svg.append(tx);
      }
      const band = pw / dados.length;
      const bw = Math.max(2, Math.min(24, band - 2));
      const cada = rotuloCada || Math.max(1, Math.ceil(dados.length / Math.max(1, Math.floor(pw / 44))));
      dados.forEach((d, i) => {
        const x = ml + i * band + (band - bw) / 2;
        const y = yOf(d.val);
        const g = S('g', { tabindex: 0, role: 'img', 'aria-label': `${d.rot}: ${fmt(d.val)} ${unidade}`.trim() });
        const p = S('path', { d: barraV(x, y, bw, Math.max(0, mt + ph - y)), fill: TEMA.serie });
        const hit = S('rect', { x: ml + i * band, y: mt, width: band, height: ph, fill: 'transparent' });
        g.append(hit, p);
        const on = () => { p.setAttribute('fill', TEMA.serieHover); mostrar(d, x + bw / 2, y); };
        const off = () => { p.setAttribute('fill', TEMA.serie); esconder(); };
        g.addEventListener('mouseenter', on); g.addEventListener('mouseleave', off);
        g.addEventListener('focus', on); g.addEventListener('blur', off);
        svg.append(g);
        if (i % cada === 0 || i === dados.length - 1) {
          const tx = S('text', { x: x + bw / 2, y: altura - 7, 'text-anchor': 'middle', fill: TEMA.texto2, 'font-size': 11 });
          tx.textContent = d.rot;
          svg.append(tx);
        }
        if (destaqueMax && i === iMax && d.val > 0) {
          const tx = S('text', { x: x + bw / 2, y: Math.max(11, y - 4), 'text-anchor': 'middle', fill: TEMA.texto, 'font-size': 11, 'font-weight': 600 });
          tx.textContent = fmt(d.val);
          svg.append(tx);
        }
      });
    } else {
      const ml = Math.min(170, Math.max(80, Math.max(...dados.map((d) => d.rot.length)) * 6.4)), mr = 52, mt = 6;
      const pw = W - ml - mr;
      const rowH = 22, bh = 14;
      svg.append(S('line', { x1: ml, x2: ml, y1: mt - 2, y2: mt + dados.length * rowH, stroke: TEMA.base, 'stroke-width': 1 }));
      dados.forEach((d, i) => {
        const y = mt + i * rowH + (rowH - bh) / 2;
        const w = (d.val / topoEixo) * pw;
        const g = S('g', { tabindex: 0, role: 'img', 'aria-label': `${d.rot}: ${fmt(d.val)} ${unidade}`.trim() });
        const hit = S('rect', { x: 0, y: mt + i * rowH, width: W, height: rowH, fill: 'transparent' });
        const p = S('path', { d: barraH(ml, y, Math.max(0, w), bh), fill: TEMA.serie });
        const lb = S('text', { x: ml - 8, y: y + bh - 3, 'text-anchor': 'end', fill: TEMA.texto2, 'font-size': 11.5 });
        lb.textContent = d.rot.length > 26 ? `${d.rot.slice(0, 25)}…` : d.rot;
        const vl = S('text', { x: ml + w + 6, y: y + bh - 3, fill: TEMA.texto, 'font-size': 11.5 });
        vl.textContent = fmt(d.val);
        g.append(hit, p, lb, vl);
        const on = () => { p.setAttribute('fill', TEMA.serieHover); mostrar(d, ml + w / 2, y + 40); };
        const off = () => { p.setAttribute('fill', TEMA.serie); esconder(); };
        g.addEventListener('mouseenter', on); g.addEventListener('mouseleave', off);
        g.addEventListener('focus', on); g.addEventListener('blur', off);
        svg.append(g);
      });
    }
    area.append(svg, dica);
  };
  btn.addEventListener('click', () => { modoTabela = !modoTabela; modoSalvo.set(titulo, modoTabela); btn.setAttribute('aria-pressed', String(modoTabela)); btn.textContent = modoTabela ? 'Gráfico' : 'Tabela'; desenhar(); });
  // já na página: desenha agora (com quadros lentos um redesenho do painel poderia trocar o gráfico antes)
  if (wrap.isConnected) desenhar(); else requestAnimationFrame(desenhar);
  return { el: wrap, atualizar(novos) { dados = novos; desenhar(); } };
}

// medidor horizontal (ex.: vagas preenchidas) com rótulo e valor em texto
export function medidor(valor, max, { rotulo = '', fmt = (v) => nf(v) } = {}) {
  const f = max > 0 ? Math.min(1, valor / max) : 0;
  return h('div.medidor', { role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': valor, 'aria-label': rotulo },
    h('div.medidor-trilho', null, h('i', { style: { width: `${(f * 100).toFixed(1)}%` } })),
    h('div.medidor-txt', null, h('span', null, rotulo), h('strong', null, `${fmt(valor)} de ${fmt(max)}`)));
}
