// Lista de monumentos (por categoria, com busca) e ficha com todos os metadados: identificação OSM,
// coordenadas, endereço, evidências, fotos de referência (só o nome do arquivo), partes estimadas e pendências.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const fmt = (v, d = 1) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

export const STATUS = {
  confirmada: 'localização confirmada',
  confirmada_por_correspondencia: 'confirmada por correspondência',
  provisoria: 'posição provisória',
  pendente: 'localização pendente',
};

const GROUPS = [
  ['patrimonio', 'Patrimônio e cultura', ['cultura', 'patrimônio', 'industrial']],
  ['religioso', 'Religiosos', ['religioso']],
  ['monumentos', 'Monumentos, parques e mirantes', ['monumento', 'parque']],
  ['comercio', 'Comércio', ['comércio']],
  ['governo', 'Governo, transporte e eventos', ['governo', 'transporte', 'espaço de eventos coberto']],
  ['telecom', 'Telecomunicações — Alto São Pedro', ['telecomunicações']],
];

function groupOf(categoria) {
  const first = String(categoria || '').split('/')[0].trim();
  for (const [key, , cats] of GROUPS) if (cats.includes(first)) return key;
  return 'patrimonio';
}

export class Panel {
  constructor(data, handlers) {
    this.data = data;
    this.h = handlers;
    this.entries = [];
    for (const r of data.referencias) {
      this.entries.push({ id: r.id, kind: 'ref', nome: r.nome_na_lista || r.nome, status: r.status, group: groupOf(r.categoria), r,
        search: norm([r.nome, r.nome_na_lista, r.categoria, r.endereco?.bairro, ...(r.registros_poi || []).map((p) => p.endereco)].join(' ')) });
    }
    data.torres.forEach((t) => {
      const ident = t.emissora && t.emissora !== 'não identificada';
      this.entries.push({ id: t.id, kind: 'torre', nome: ident ? `Torre ${t.emissora}` : `Torre OSM ${t.osm.id}`,
        status: ident ? 'confirmada' : 'emissora_nao_identificada', group: 'telecom', r: t,
        search: norm(['torre', t.emissora, ...(t.candidatos || []).map((c) => c.site), t.osm.id].join(' ')) });
    });
    for (const p of data.emissoras_pendentes || []) {
      this.entries.push({ id: `pendente-${norm(p.emissora).replace(/\W+/g, '-')}`, kind: 'pendente', nome: `Torre ${p.emissora}`,
        status: 'pendente', group: 'telecom', r: p, search: norm(`torre ${p.emissora} pendente`) });
    }
    this.byId = new Map(this.entries.map((e) => [e.id, e]));
    this.list = document.getElementById('list');
    this.info = document.getElementById('info');
    this.search = document.getElementById('search');
    this.search.addEventListener('input', () => this.render());
    document.getElementById('panel-toggle').addEventListener('click', () => {
      const p = document.getElementById('panel');
      p.classList.toggle('collapsed');
      document.getElementById('panel-toggle').textContent = p.classList.contains('collapsed') ? '☰' : '‹';
    });
    this.render();
  }

  badge(status) {
    if (status === 'emissora_nao_identificada') return '<span class="badge provisoria">emissora não identificada</span>';
    return `<span class="badge ${esc(status)}">${esc((STATUS[status] || status).replace('localização ', ''))}</span>`;
  }

  render() {
    const q = norm(this.search.value.trim());
    const html = [];
    for (const [key, title] of GROUPS) {
      const items = this.entries.filter((e) => e.group === key && (!q || e.search.includes(q) || norm(e.nome).includes(q)));
      if (!items.length) continue;
      html.push(`<li class="cat">${esc(title)}</li>`);
      for (const e of items) {
        html.push(`<li class="item${e.id === this.selected ? ' sel' : ''}" data-id="${esc(e.id)}"><span class="nm">${esc(e.nome)}</span>${this.badge(e.status)}</li>`);
      }
    }
    if (!html.length) html.push('<li class="cat">nenhum resultado</li>');
    this.list.innerHTML = html.join('');
    for (const li of this.list.querySelectorAll('li.item')) li.addEventListener('click', () => this.h.select(li.dataset.id, 'lista'));
  }

  highlight(id) {
    this.selected = id;
    for (const li of this.list.querySelectorAll('li.item')) li.classList.toggle('sel', li.dataset.id === id);
    const li = this.list.querySelector(`li.item[data-id="${CSS.escape(id)}"]`);
    if (li) li.scrollIntoView({ block: 'nearest' });
  }

  close() {
    this.info.classList.add('hidden');
    this.highlight(null);
  }

  show(id, mode) {
    const e = this.byId.get(id);
    if (!e) return;
    this.highlight(id);
    const html = e.kind === 'ref' ? this.refCard(e.r, mode) : e.kind === 'torre' ? this.towerCard(e.r, mode) : this.pendingCard(e.r);
    this.info.innerHTML = `<button class="close" title="Fechar" aria-label="Fechar">×</button>${html}`;
    this.info.classList.remove('hidden');
    this.info.scrollTop = 0;
    this.info.querySelector('.close').addEventListener('click', () => this.h.close());
    for (const b of this.info.querySelectorAll('[data-act]')) {
      b.addEventListener('click', () => this.h.action(b.dataset.act, id));
    }
  }

  actions(mode) {
    return `<div class="row actions">${mode === 'map'
      ? '<button data-act="3d">Explorar em 3D</button>'
      : '<button data-act="goto">Ir até o monumento</button><button data-act="map">Ver no mapa</button>'}</div>`;
  }

  osmLink(o) {
    if (!o || !o.id) return 'sem objeto OSM';
    return `<a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.tipo)} ${esc(o.id)}</a>${o.versao ? ` (versão ${esc(o.versao)})` : ''}`;
  }

  refCard(r, mode) {
    const m = r.modelo || {};
    const end = r.endereco || {};
    const bb = m.bbox;
    const dims = bb ? `${fmt(bb[1][0] - bb[0][0])} × ${fmt(bb[1][1] - bb[0][1])} m em planta, ${fmt(bb[1][2])} m de altura máxima` : '';
    const li = (arr, cls = '') => (arr && arr.length ? `<ul class="${cls}">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">—</p>');
    return `
<h2>${esc(r.nome)}</h2>
<div class="row">${this.badge(r.status)}<span class="muted">confiança ${esc(r.confianca || '—')} · fidelidade ${esc(r.fidelidade || '—')}</span></div>
<p class="muted">${esc(r.categoria)}${end.bairro ? ` · ${esc(end.bairro)}` : ''}${r.nome_na_lista && r.nome_na_lista !== r.nome ? ` · na lista: “${esc(r.nome_na_lista)}”` : ''}</p>
${this.actions(mode)}
<h3>Localização</h3>
<ul>
  <li>${fmt(r.lat, 6)}, ${fmt(r.lon, 6)} · altitude ${fmt(r.alt)} m</li>
  <li>OpenStreetMap: ${this.osmLink(r.osm)}${r.osm?.nome ? ` — “${esc(r.osm.nome)}”` : ''}</li>
  ${(r.osm_relacionados || []).map((o) => `<li>relacionado: ${this.osmLink(o)}${o.nome ? ` — ${esc(o.nome)}` : ''}</li>`).join('')}
  ${(r.registros_poi || []).map((p) => `<li>registro: ${esc(p.nome)}${p.endereco ? `, ${esc(p.endereco)}` : ''} (${fmt(p.distancia_m)} m)</li>`).join('')}
  ${(end.vias_osm_proximas || []).length ? `<li>vias próximas: ${end.vias_osm_proximas.slice(0, 3).map((v) => `${esc(v.via)} (${fmt(v.distancia_m, 0)} m)`).join(', ')}</li>` : ''}
  ${r.fachada_azimute != null ? `<li>fachada principal voltada para ${fmt(r.fachada_azimute, 0)}° (azimute)</li>` : ''}
</ul>
<h3>Evidências da identificação</h3>${li(r.evidencias)}
<h3>Fotografias de referência</h3>
${(r.fotos || []).length ? `<ul>${r.fotos.map((f) => `<li><code>${esc(f.arquivo)}</code> — ${esc(f.descricao)}</li>`).join('')}</ul>
<p class="muted">Fotos enviadas pelo usuário; não são publicadas no repositório.</p>` : '<p class="est">Sem fotografia: modelo baseado no contorno OSM e em tipologia; detalhes estimados.</p>'}
<h3>Partes estimadas</h3>${li(r.partes_estimadas, 'est')}
${(r.pendencias || []).length ? `<h3>Pendências</h3>${li(r.pendencias, 'est')}` : ''}
<h3>Modelo 3D</h3>
<ul>
  ${dims ? `<li>${dims}</li>` : ''}
  ${m.triangulos ? `<li>${m.triangulos.toLocaleString('pt-BR')} triângulos (detalhado)${m.triangulos_lod1 ? `, ${m.triangulos_lod1.toLocaleString('pt-BR')} (distante)` : ''}</li>` : ''}
  ${(m.fontes || []).map((f) => `<li>fonte: ${esc(f)}</li>`).join('')}
  ${m.arquivo ? `<li>arquivo: <a href="${esc(m.arquivo)}" download><code>${esc(m.arquivo)}</code></a></li>` : ''}
</ul>`;
  }

  towerCard(t, mode) {
    const ident = t.emissora && t.emissora !== 'não identificada';
    return `
<h2>${ident ? `Torre — ${esc(t.emissora)}` : 'Torre de telecomunicações'}</h2>
<div class="row">${this.badge(ident ? 'confirmada' : 'emissora_nao_identificada')}<span class="muted">posição: objeto OSM</span></div>
<p class="muted">Alto São Pedro · ${ident ? `atribuição com confiança ${esc(t.confianca_emissora)}` : 'emissora não identificada nos dados disponíveis'}</p>
${this.actions(mode)}
<h3>Localização</h3>
<ul>
  <li>${fmt(t.lat, 6)}, ${fmt(t.lon, 6)} · altitude ${fmt(t.alt)} m</li>
  <li>OpenStreetMap: ${this.osmLink(t.osm)} (${esc(t.osm.classe)})</li>
  ${(t.candidatos || []).map((c) => `<li>candidato próximo: ${esc(c.site)} — ${fmt(c.distancia_m)} m (${esc(c.fonte)})</li>`).join('')}
</ul>
<h3>Partes estimadas</h3><ul class="est">${(t.partes_estimadas || []).map((x) => `<li>${esc(x)}</li>`).join('')}
<li>altura usada no modelo: ${fmt(t.altura_estimada_m, 0)} m</li></ul>`;
  }

  pendingCard(p) {
    return `
<h2>Torre ${esc(p.emissora)}</h2>
<div class="row">${this.badge('pendente')}</div>
<p>Não posicionada no mapa: ${esc(p.motivo)}.</p>
<p class="est">Para posicionar, envie uma referência adicional: endereço ou coordenadas da torre, ou uma foto que mostre o entorno
(outras torres, ruas, edifícios). Nenhuma posição foi inventada.</p>`;
  }
}
