// Texturas desenhadas em canvas: logotipo do evento (sol nascendo sobre a estrada), faixas dos arcos,
// placas das tendas, telão de LED, placas de km e pintura dos ônibus. Tudo gerado aqui (sem marcas reais).
import * as THREE from 'three';

export const COR = {
  laranja: '#ff8a3d', laranjaEsc: '#e2621b', teal: '#138a8a', tealEsc: '#0d5f63', azul: '#2f7fd6',
  verde: '#2f9e55', branco: '#ffffff', tinta: '#1d232b', amarelo: '#ffc93c',
};

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function texture(c, { srgb = true, repeat = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// texto que cabe na largura (reduz a fonte até caber)
export function fitText(ctx, text, x, y, maxW, size, weight = 800, family = 'system-ui, sans-serif') {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > 8) { s -= 2; ctx.font = `${weight} ${s}px ${family}`; }
  ctx.fillText(text, x, y);
  return s;
}

// símbolo: sol nascendo atrás de uma estrada em perspectiva, com uma pessoa caminhando
export function drawLogo(ctx, cx, cy, r, { mono = false } = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  const sol = mono ? '#fff' : COR.laranja, raio = mono ? '#fff' : COR.amarelo, via = mono ? '#fff' : COR.teal;
  // raios
  ctx.strokeStyle = raio;
  ctx.lineWidth = r * 0.09;
  ctx.lineCap = 'round';
  for (let k = 0; k < 9; k++) {
    const a = Math.PI + (k / 8) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62 + r * 0.1);
    ctx.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92 + r * 0.1);
    ctx.stroke();
  }
  // sol (meio disco)
  ctx.fillStyle = sol;
  ctx.beginPath();
  ctx.arc(0, r * 0.1, r * 0.5, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  // estrada
  ctx.fillStyle = via;
  ctx.beginPath();
  ctx.moveTo(-r * 0.12, r * 0.14);
  ctx.lineTo(r * 0.12, r * 0.14);
  ctx.lineTo(r * 0.62, r * 0.95);
  ctx.lineTo(-r * 0.62, r * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = mono ? 'rgba(0,0,0,0.5)' : '#fff';
  ctx.lineWidth = r * 0.05;
  ctx.setLineDash([r * 0.12, r * 0.1]);
  ctx.beginPath();
  ctx.moveTo(0, r * 0.18);
  ctx.lineTo(0, r * 0.93);
  ctx.stroke();
  ctx.setLineDash([]);
  // pessoa caminhando (silhueta simples)
  ctx.fillStyle = mono ? '#fff' : COR.tinta;
  ctx.strokeStyle = ctx.fillStyle;
  const px = r * 0.42, py = r * 0.2;
  ctx.beginPath(); ctx.arc(px, py - r * 0.2, r * 0.07, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = r * 0.075;
  ctx.beginPath();
  ctx.moveTo(px, py - r * 0.12); ctx.lineTo(px - r * 0.02, py + r * 0.1);
  ctx.lineTo(px - r * 0.1, py + r * 0.3);
  ctx.moveTo(px - r * 0.02, py + r * 0.1); ctx.lineTo(px + r * 0.08, py + r * 0.28);
  ctx.moveTo(px, py - r * 0.06); ctx.lineTo(px + r * 0.1, py + r * 0.04);
  ctx.moveTo(px, py - r * 0.06); ctx.lineTo(px - r * 0.1, py + r * 0.02);
  ctx.stroke();
  ctx.restore();
}

// faixa de arco / portal: fundo do evento, logotipo à esquerda, título e subtítulo
export function bannerTexture(title, sub, { bg = COR.teal, fg = '#fff', accent = COR.laranja, w = 1024, h = 192 } = {}) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = accent;
  g.fillRect(0, h - 16, w, 16);
  g.fillRect(0, 0, w, 6);
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.arc(h * 0.55, h * 0.5, h * 0.4, 0, Math.PI * 2);
  g.fill();
  drawLogo(g, h * 0.55, h * 0.45, h * 0.36);
  g.fillStyle = fg;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const x0 = h * 1.1;
  fitText(g, title, x0, sub ? h * 0.38 : h * 0.5, w - x0 - 20, sub ? 74 : 92);
  if (sub) { g.globalAlpha = 0.92; fitText(g, sub, x0, h * 0.72, w - x0 - 20, 40, 600); g.globalAlpha = 1; }
  return texture(c);
}

// listras da boia do arco inflável
export function stripesTexture(a = COR.laranja, b = '#ffffff') {
  const c = canvas(256, 16);
  const g = c.getContext('2d');
  for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? b : a; g.fillRect(k * 32, 0, 32, 16); }
  return texture(c, { repeat: true });
}

// placas das tendas: 0 água, 1 alimento saudável, 2 medicação (cruz verde: a cruz vermelha é emblema protegido)
export function tentSignTexture(kind) {
  const c = canvas(512, 160);
  const g = c.getContext('2d');
  const bg = [COR.azul, COR.verde, '#ffffff'][kind];
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = kind === 2 ? COR.verde : '#fff';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  if (kind === 2) {
    g.fillRect(34, 50, 92, 60); g.fillRect(50, 34, 60, 92);
    g.fillStyle = '#0b5c2c';
    fitText(g, 'MEDICAÇÃO', 150, 62, 340, 64);
    g.fillStyle = '#2b3138';
    fitText(g, 'apoio de saúde', 150, 116, 340, 36, 600);
  } else if (kind === 0) {
    // gota
    g.beginPath(); g.moveTo(80, 26); g.bezierCurveTo(130, 90, 120, 134, 80, 134); g.bezierCurveTo(40, 134, 30, 90, 80, 26); g.fill();
    fitText(g, 'ÁGUA', 150, 62, 340, 72);
    fitText(g, 'ponto de hidratação', 150, 116, 340, 34, 600);
  } else {
    // maçã
    g.beginPath(); g.arc(66, 92, 34, 0, Math.PI * 2); g.arc(98, 92, 34, 0, Math.PI * 2); g.fill();
    g.fillRect(78, 34, 8, 26);
    fitText(g, 'ALIMENTO', 150, 56, 340, 60);
    fitText(g, 'saudável · frutas', 150, 114, 340, 34, 600);
  }
  return texture(c);
}

// atlas com as placas de km (0..maxKm), células de 128x64 em 8 colunas
export function kmAtlas(maxKm) {
  const cols = 8, rows = Math.ceil((maxKm + 1) / cols);
  const c = canvas(cols * 128, rows * 64);
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let k = 0; k <= maxKm; k++) {
    const x = (k % cols) * 128, y = Math.floor(k / cols) * 64;
    g.fillStyle = COR.laranja;
    g.fillRect(x + 2, y + 2, 124, 60);
    g.fillStyle = '#fff';
    g.fillRect(x + 6, y + 6, 116, 52);
    g.fillStyle = COR.tinta;
    g.font = '700 16px system-ui, sans-serif';
    g.fillText('KM', x + 64, y + 18);
    g.font = '900 30px system-ui, sans-serif';
    g.fillText(String(k), x + 64, y + 42);
  }
  return { tex: texture(c), cols, rows };
}

// pintura lateral dos ônibus
export function busTexture(kind) {
  const c = canvas(1024, 256);
  const g = c.getContext('2d');
  g.fillStyle = '#f4f6f8';
  g.fillRect(0, 0, 1024, 256);
  // janelas (faixa escura)
  g.fillStyle = '#26323d';
  g.fillRect(60, 40, 900, 90);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  for (let k = 0; k < 9; k++) g.fillRect(70 + k * 100, 44, 4, 82);
  g.fillStyle = kind === 'apoio' ? COR.laranja : COR.teal;
  g.fillRect(0, 150, 1024, 40);
  g.fillStyle = kind === 'apoio' ? COR.teal : COR.laranja;
  g.fillRect(0, 190, 1024, 10);
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  fitText(g, kind === 'apoio' ? 'ÔNIBUS DE APOIO · CAMINHADA CENTER VALE' : 'VOLTA PARA TAUBATÉ · CAMINHADA CENTER VALE', 40, 171, 940, 30);
  g.fillStyle = '#20262d';
  g.fillRect(960, 40, 50, 150); // porta
  return texture(c);
}

export function busFrontTexture(kind) {
  const c = canvas(256, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#f4f6f8';
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#26323d';
  g.fillRect(14, 28, 228, 64);
  g.fillStyle = '#111';
  g.fillRect(20, 4, 216, 22);
  g.fillStyle = '#ffb000';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitText(g, kind === 'apoio' ? 'APOIO' : 'TAUBATÉ', 128, 15, 200, 18, 800, 'monospace');
  return texture(c);
}

// telão de LED: título, linha de apoio e destaque (número grande ou nomes)
export class Telao {
  constructor(w = 1024, h = 576) {
    this.c = canvas(w, h);
    this.g = this.c.getContext('2d');
    this.tex = texture(this.c);
    this.key = '';
    this.show({ titulo: 'Caminhada Center Vale', linha: 'Jardim Gurilândia → Center Vale Shopping' });
  }

  show({ titulo = '', linha = '', grande = '', lista = null, cor = COR.laranja }) {
    const key = JSON.stringify([titulo, linha, grande, lista, cor]);
    if (key === this.key) return;
    this.key = key;
    const { g, c } = this;
    const w = c.width, h = c.height;
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0b2d3a');
    grad.addColorStop(1, '#10424a');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.fillStyle = cor;
    g.fillRect(0, h - 22, w, 22);
    drawLogo(g, 92, 92, 66, { mono: false });
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    fitText(g, 'CAMINHADA CENTER VALE', 180, 70, w - 200, 46);
    g.globalAlpha = 0.85;
    fitText(g, linha, 180, 124, w - 200, 30, 600);
    g.globalAlpha = 1;
    g.textAlign = 'center';
    if (lista) {
      fitText(g, titulo, w / 2, 210, w - 80, 52);
      lista.slice(0, 3).forEach((l, i) => {
        g.fillStyle = [COR.amarelo, '#d9e2ea', '#f0a868'][i];
        fitText(g, l, w / 2, 300 + i * 78, w - 100, 50, 800);
      });
    } else if (grande) {
      fitText(g, titulo, w / 2, 220, w - 80, 54);
      g.fillStyle = cor;
      fitText(g, grande, w / 2, 380, w - 80, 190, 900);
    } else {
      fitText(g, titulo, w / 2, 300, w - 80, 72);
    }
    // grade de LED
    g.fillStyle = 'rgba(0,0,0,0.16)';
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    this.tex.needsUpdate = true;
  }
}
