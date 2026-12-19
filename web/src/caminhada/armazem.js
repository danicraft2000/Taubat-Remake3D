// localStorage protegido: em alguns navegadores e em quadros com sandbox (iframes) ele não existe ou lança erro.
// Sem ele o jogo funciona igual, só não guarda nada entre visitas.
export const lerLocal = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const gravarLocal = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
export const apagarLocal = (k) => { try { localStorage.removeItem(k); } catch { /* sem armazenamento */ } };
