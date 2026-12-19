// Baixa um arquivo binário. Direto (.bin, .glb...) ou, se o nome terminar em .json, em base64 dentro de um
// JSON { base64 } — formato usado onde a hospedagem só serve tipos de texto (ex.: o jogo publicado como artefato).
export async function baixarBinario(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  if (!/\.json$/i.test(url)) return r.arrayBuffer();
  const { base64 } = await r.json();
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64).buffer;
  const s = atob(base64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}
