// Minimapa: recorte do mapa base (overview.png, 6 m/px) centrado no ponto de interesse, posição e direção
// da câmera e os monumentos. Clique para ir até o ponto; roda do mouse para aproximar/afastar.
export class Minimap {
  constructor(canvas, img, meta, points, onClick) {
    Object.assign(this, { canvas, img, meta, points, onClick });
    this.ctx = canvas.getContext('2d');
    this.span = 2600; // largura visível (m)
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cssW = canvas.width; this.cssH = canvas.height;
    canvas.style.width = `${this.cssW}px`; canvas.style.height = `${this.cssH}px`;
    canvas.width = this.cssW * dpr; canvas.height = this.cssH * dpr;
    this.dpr = dpr;
    this.center = { x: 0, y: 0 };
    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect();
      const [x, y] = this.toLocal(e.clientX - r.left, e.clientY - r.top);
      // monumento mais próximo do clique (até 12 px)
      let best = null, bd = 12 * this.mpp();
      for (const p of this.points) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bd) { bd = d; best = p; }
      }
      this.onClick(x, y, best);
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.span = Math.min(14000, Math.max(700, this.span * (e.deltaY > 0 ? 1.2 : 1 / 1.2)));
      this.draw(this.last || {});
    }, { passive: false });
  }

  mpp() { return this.span / this.cssW; }

  toLocal(px, py) {
    const m = this.mpp();
    return [this.center.x + (px - this.cssW / 2) * m, this.center.y - (py - this.cssH / 2) * m];
  }

  toPx(x, y) {
    const m = this.mpp();
    return [this.cssW / 2 + (x - this.center.x) / m, this.cssH / 2 - (y - this.center.y) / m];
  }

  draw(st) {
    this.last = st;
    if (st.cx !== undefined) this.center = { x: st.cx, y: st.cy };
    const c = this.ctx, W = this.cssW, H = this.cssH, M = this.meta;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = '#d9d4c7';
    c.fillRect(0, 0, W, H);
    const m = this.mpp();
    const sx = (this.center.x - (W / 2) * m - M.x0) / M.m_por_px;
    const sy = (M.y1 - (this.center.y + (H / 2) * m)) / M.m_por_px;
    const sw = (W * m) / M.m_por_px, sh = (H * m) / M.m_por_px;
    if (this.img) c.drawImage(this.img, sx, sy, sw, sh, 0, 0, W, H);
    // monumentos
    for (const p of this.points) {
      const [x, y] = this.toPx(p.x, p.y);
      if (x < -5 || y < -5 || x > W + 5 || y > H + 5) continue;
      c.beginPath();
      c.arc(x, y, p.sel ? 5 : 3.4, 0, Math.PI * 2);
      c.fillStyle = p.sel ? '#f2a541' : p.kind === 'torre' ? '#7a5cc4' : '#c8402c';
      c.fill();
      c.lineWidth = 1.2;
      c.strokeStyle = '#fff';
      c.stroke();
    }
    // câmera: posição e cone de visão
    if (st.camx !== undefined) {
      const [x, y] = this.toPx(st.camx, st.camy);
      const a = st.heading; // rad, 0 = norte, horário
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 26, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
      c.closePath();
      c.fillStyle = 'rgba(242,165,65,0.35)';
      c.fill();
      c.beginPath();
      c.arc(0, 0, 4.5, 0, Math.PI * 2);
      c.fillStyle = '#1b6fd6';
      c.fill();
      c.strokeStyle = '#fff';
      c.lineWidth = 1.5;
      c.stroke();
      c.restore();
    }
    // escala
    const bar = [100, 200, 500, 1000, 2000].find((v) => v / m > 50) || 2000;
    c.fillStyle = 'rgba(0,0,0,0.6)';
    c.fillRect(8, H - 16, bar / m, 4);
    c.font = '10px system-ui, sans-serif';
    c.fillText(bar >= 1000 ? `${bar / 1000} km` : `${bar} m`, 8, H - 20);
    c.fillText('N ↑', W - 26, 14);
  }
}
