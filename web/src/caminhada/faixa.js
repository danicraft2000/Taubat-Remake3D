// Faixa azul do percurso (como a "linha azul" das maratonas): uma malha fina sobre o chão, de 0,5 m vista
// de perto e mais larga com a câmera alta (até 1,6 m), para seguir visível sem dominar a cena.
// Antes ela era pintada na textura do chão (0,5 m por pixel) e, vista de perto no modo Caminhante,
// ondulava em degraus. Como malha ela fica nítida a qualquer distância.
// Só existe perto da câmera (até 900 m): ali o terreno está na resolução máxima e Terreno.height usa a
// mesma triangulação da malha do chão, então a faixa assenta sem flutuar nem afundar.
import * as THREE from 'three';

const PASSO = 2;    // m entre amostras ao longo da rota
const RAIO = 900;   // m ao redor da câmera (o terreno de resolução máxima vai até 1.300 m)
const ALTO = 1500;  // câmera acima disso (m sobre o chão): a faixa teria menos de 1 px e some
const MAX = 6000;   // amostras no máximo (12 km de faixa)
const ERGUE = 0.04; // m acima do chão (mais o polygonOffset)

// distância do ponto (px, py) ao segmento a-b
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

export class FaixaRota {
  constructor(parent, rota, terreno) {
    this.rota = rota;
    this.terreno = terreno;
    this.pos = new Float32Array(MAX * 2 * 3);
    const nor = new Float32Array(MAX * 2 * 3);
    for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    this.idx = new Uint32Array((MAX - 1) * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.geo = g;
    const mat = new THREE.MeshLambertMaterial({
      color: 0x1c68e2, emissive: 0x081c40, // um pouco de brilho próprio para não sumir à noite
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'faixa-azul';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
    this.cx = Infinity;
    this.cy = Infinity;
    this.meia = 0;
    this.c = {};
    this.d = {};
  }

  // refaz a faixa quando a câmera anda mais de 60 m ou sobe/desce o bastante para mudar a largura
  update(cx, cy, hag) {
    this.mesh.visible = hag < ALTO;
    if (!this.mesh.visible) return;
    // meia largura: 0,25 m até 20 m de altura, crescendo até 0,8 m (em passos de 5 cm)
    const meia = Math.round(Math.min(0.8, Math.max(0.25, 0.25 + (hag - 20) * 0.0025)) * 20) / 20;
    if (meia === this.meia && Math.hypot(cx - this.cx, cy - this.cy) < 60) return;
    this.cx = cx;
    this.cy = cy;
    this.meia = meia;
    const R = this.rota, X = R.x, Y = R.y, S = R.s;
    // trechos da rota (em s) que passam a menos de RAIO da câmera
    const trechos = [];
    let a = -1, b = -1;
    for (let i = 0; i < R.n - 1; i++) {
      if (distSeg(cx, cy, X[i], Y[i], X[i + 1], Y[i + 1]) < RAIO) {
        if (a < 0) a = S[i];
        b = S[i + 1];
      } else if (a >= 0) { trechos.push([a, b]); a = -1; }
    }
    if (a >= 0) trechos.push([a, b]);
    const T = this.terreno, pos = this.pos, idx = this.idx, c = this.c, d = this.d;
    let k = 0, ni = 0;
    for (const [s0, s1] of trechos) {
      let junto = false; // a amostra anterior pertence à mesma tira
      const n = Math.ceil((s1 - s0) / PASSO);
      for (let j = 0; j <= n && k < MAX; j++) {
        const s = Math.min(s1, s0 + j * PASSO);
        R.ponto(s, 0, c);
        // segmentos longos podem sair do raio: corta a tira ali
        if (Math.hypot(c.x - cx, c.y - cy) > RAIO + 50) { junto = false; continue; }
        R.direcao(s, 3, d); // direção suavizada: a faixa não abre nem dobra nos vértices
        const nx = -d.dy * meia, ny = d.dx * meia; // para a esquerda de quem caminha
        const xl = c.x + nx, yl = c.y + ny, xr = c.x - nx, yr = c.y - ny;
        const o = k * 6;
        pos[o] = xl; pos[o + 1] = T.height(xl, yl) + ERGUE; pos[o + 2] = -yl;
        pos[o + 3] = xr; pos[o + 4] = T.height(xr, yr) + ERGUE; pos[o + 5] = -yr;
        if (junto) {
          const p = 2 * (k - 1), q = 2 * k; // face para cima (+Y)
          idx[ni] = p; idx[ni + 1] = p + 1; idx[ni + 2] = q;
          idx[ni + 3] = p + 1; idx[ni + 4] = q + 1; idx[ni + 5] = q;
          ni += 6;
        }
        junto = true;
        k++;
      }
    }
    this.geo.setDrawRange(0, ni);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.index.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mesh.material.dispose();
  }
}
