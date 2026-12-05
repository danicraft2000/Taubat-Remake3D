// Rótulos HTML sobre a cena: alfinetes dos monumentos (clicáveis) e nomes dos bairros (vista aérea).
import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

export class Labels {
  constructor(container, man, onPick) {
    this.renderer = new CSS2DRenderer();
    this.renderer.domElement.className = 'labels';
    Object.assign(this.renderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.pins = [];
    this.bairros = [];
    this.onPick = onPick;
    for (const b of man.bairros || []) {
      const el = document.createElement('div');
      el.className = 'bairro';
      el.textContent = b.nome;
      const o = new CSS2DObject(el);
      o.position.set(b.x, b.z + 60, -b.y);
      this.scene.add(o);
      this.bairros.push(o);
    }
  }

  addPin(item, name, cls) {
    const el = document.createElement('div');
    el.className = `lbl ${cls || ''}`;
    el.innerHTML = '<span class="pin"><i></i><b></b></span>';
    el.querySelector('b').textContent = name;
    el.addEventListener('click', (e) => { e.stopPropagation(); this.onPick(item.ref.id); });
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    const o = new CSS2DObject(el);
    o.center.set(0.5, 1.0);
    const p = item.group.position;
    o.position.set(p.x + item.center.x, p.y + item.top + 4, p.z + item.center.z);
    o.userData = { id: item.ref.id, kind: item.kind };
    this.scene.add(o);
    this.pins.push(o);
    return o;
  }

  select(id) {
    for (const o of this.pins) o.element.classList.toggle('sel', o.userData.id === id);
    this.selected = id;
  }

  update(camera, renderer, heightAboveGround) {
    const cp = camera.position;
    for (const o of this.pins) {
      const d = o.position.distanceTo(cp);
      const torre = o.userData.kind === 'torre';
      // ao nível da rua só os próximos: de longe os rótulos se amontoam no horizonte
      const max = torre ? 700 : heightAboveGround < 40 ? 1500 : 6500;
      const sel = o.userData.id === this.selected;
      o.visible = sel || d < max;
      if (o.visible) o.element.style.opacity = sel ? 1 : String(Math.min(1, Math.max(0.25, 1.15 - d / max)));
    }
    const aerial = heightAboveGround > 140;
    for (const o of this.bairros) {
      const d = o.position.distanceTo(cp);
      o.visible = aerial && d > 500 && d < 9000;
      if (o.visible) o.element.style.opacity = String(Math.min(1, (heightAboveGround - 140) / 300) * Math.min(1, (9000 - d) / 2500));
    }
    this.renderer.render(this.scene, camera);
  }

  setSize(w, h) { this.renderer.setSize(w, h); }
}
