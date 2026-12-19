// Utilidades da interface: criação de elementos, números em português, avisos (toasts) e janelas.
export function h(tag, attrs = null, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export const nf = (n, d = 0) => (n == null || !isFinite(n) ? '—' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const pct = (x, d = 0) => `${nf(x * 100, d)}%`;
export const kmTxt = (s, d = 1) => `km ${nf(s / 1000, d)}`;
export const peito = (n) => String(n ?? 0).padStart(4, '0');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ícones de status (sempre com texto ao lado: a cor nunca é a única pista)
export const ICONE = { info: 'ℹ', bom: '✓', aviso: '!', critico: '✕' };
export const ROTULO = { info: 'Info', bom: 'Ok', aviso: 'Atenção', critico: 'Crítico' };

export class Avisos {
  constructor(root) {
    this.el = h('div.toasts', { role: 'status', 'aria-live': 'polite' });
    root.append(this.el);
    this.ultimo = new Map();
  }
  mostrar(txt, tipo = 'info', dur = 4200) {
    // evita repetir a mesma mensagem em sequência
    const now = performance.now();
    if (this.ultimo.get(txt) > now - 2500) return;
    this.ultimo.set(txt, now);
    const t = h(`div.toast.${tipo}`, null, h('span.ico', { 'aria-hidden': 'true' }, ICONE[tipo] || 'ℹ'), h('span.sr', null, `${ROTULO[tipo] || 'Info'}: `), h('span', null, txt));
    this.el.prepend(t);
    while (this.el.children.length > 5) this.el.lastChild.remove();
    setTimeout(() => { t.classList.add('sai'); setTimeout(() => t.remove(), 400); }, dur);
  }
}

// janela modal simples; devolve {el, body, fechar}
export function modal(root, { titulo, classe = '', fechavel = true, onFechar = null } = {}) {
  const fundo = h('div.modal-fundo');
  const body = h('div.modal-corpo');
  const fechar = () => { fundo.remove(); document.removeEventListener('keydown', onKey); onFechar && onFechar(); };
  // Esc fecha só a janela de cima
  const onKey = (e) => {
    if (e.key !== 'Escape' || !fechavel) return;
    const todos = root.querySelectorAll('.modal-fundo');
    if (todos[todos.length - 1] === fundo) { e.stopImmediatePropagation(); fechar(); }
  };
  const box = h(`div.modal.${classe}`.replace(/\.$/, ''), { role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo || 'Janela' },
    titulo || fechavel ? h('div.modal-topo', null, titulo ? h('h2', null, titulo) : null,
      fechavel ? h('button.fechar', { onclick: fechar, 'aria-label': 'Fechar', title: 'Fechar (Esc)' }, '×') : null) : null,
    body);
  fundo.append(box);
  if (fechavel) fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fechar(); });
  document.addEventListener('keydown', onKey);
  root.append(fundo);
  return { el: box, body, fechar };
}

// campo rotulado
export function campo(rotulo, input, dica = '', erro = '') {
  const id = input.id || `f${Math.random().toString(36).slice(2, 8)}`;
  input.id = id;
  return h('div.campo', null, h('label', { for: id }, rotulo), input, dica ? h('small.dica', null, dica) : null, h('small.erro', { 'aria-live': 'polite' }, erro));
}

// Dentro de um quadro com sandbox (ex.: o jogo publicado como artefato) o navegador pode bloquear downloads
// e confirm(): aí o jogo usa as janelas abaixo no lugar deles.
export const emQuadro = (() => { try { return window.self !== window.top; } catch { return true; } })();

// pergunta de confirmação dentro da página (no lugar de confirm()); devolve Promise<boolean>
export function confirmar(root, texto, { titulo = 'Confirmar', sim = 'Confirmar', nao = 'Voltar', perigo = false } = {}) {
  return new Promise((resolve) => {
    let ok = false;
    const m = modal(root, { classe: 'confirmar', titulo, onFechar: () => resolve(ok) });
    const bNao = h('button.btn', { onclick: () => m.fechar() }, nao);
    const bSim = h(`button.btn.${perigo ? 'perigo' : 'prim'}`, { onclick: () => { ok = true; m.fechar(); } }, sim);
    m.body.append(h('p', null, texto), h('div.acoes.fim', null, bNao, bSim));
    (perigo ? bNao : bSim).focus(); // ação destrutiva: o Enter sem querer não apaga nada
  });
}

// copia texto para a área de transferência; false se o navegador recusar
export async function copiarTexto(txt) {
  try { await navigator.clipboard.writeText(txt); return true; } catch { return false; }
}

// janela com um texto pronto para copiar (no lugar de um download bloqueado)
export function telaCopiar(root, { titulo, texto, nota = '', avisar = null }) {
  const m = modal(root, { classe: 'copiar', titulo });
  const area = h('textarea.copiar-texto', { readOnly: true, rows: 12, spellcheck: false, 'aria-label': titulo }, texto);
  const bt = h('button.btn.prim', { onclick: async () => {
    if (await copiarTexto(texto)) { avisar?.('Copiado! Cole numa planilha ou num editor de texto.', 'bom'); return; }
    area.focus();
    area.select();
    avisar?.('O navegador não deixou copiar sozinho: o texto ficou selecionado, use Ctrl+C.', 'aviso');
  } }, 'Copiar');
  if (nota) m.body.append(h('p.nota', null, nota));
  m.body.append(area, h('div.acoes', null, bt));
  bt.focus();
  return m;
}

// download de texto (CSV) ou canvas (PNG)
export function baixar(nome, conteudo, tipo = 'text/csv;charset=utf-8') {
  const blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo });
  const a = h('a', { href: URL.createObjectURL(blob), download: nome });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
