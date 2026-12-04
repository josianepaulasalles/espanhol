// Leitura em voz alta (speechSynthesis) com voz em espanhol, quando o navegador tiver.
let vozes = [];
let preferida = '';
let velocidade = 0.95;

function carregar() {
  try { vozes = window.speechSynthesis?.getVoices?.().filter((v) => v.lang?.toLowerCase().startsWith('es')) || []; } catch { vozes = []; }
}
if ('speechSynthesis' in window) {
  carregar();
  window.speechSynthesis.onvoiceschanged = carregar;
}

export function configurarVoz(nome, vel) { preferida = nome || ''; velocidade = vel || 0.95; }
export function vozesEspanhol() { carregar(); return vozes; }
export function temVoz() { carregar(); return 'speechSynthesis' in window && vozes.length > 0; }

export function falar(texto) {
  if (!('speechSynthesis' in window)) return false;
  carregar();
  const u = new SpeechSynthesisUtterance(String(texto).replace(/___/g, '…'));
  const v = vozes.find((x) => x.name === preferida) || vozes.find((x) => /es-(ES|MX|US|419)/i.test(x.lang)) || vozes[0];
  if (v) u.voice = v;
  u.lang = v?.lang || 'es-ES';
  u.rate = velocidade;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  return true;
}

export function parar() { try { window.speechSynthesis?.cancel(); } catch { /* nada */ } }
