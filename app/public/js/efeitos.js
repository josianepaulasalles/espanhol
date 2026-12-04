// Sons curtos (Web Audio), confete em canvas e selo de XP.
// Tudo respeita a preferência de sons e o movimento reduzido.
let ctx = null;
let somAtivo = true;
const reduzido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function configurarSom(ativo) { somAtivo = !!ativo; }
export function somLigado() { return somAtivo; }

function tom(freq, dur = 0.09, tipo = 'sine', vol = 0.06, atraso = 0) {
  if (!somAtivo) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t0 = ctx.currentTime + atraso;
    o.type = tipo; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  } catch { /* sem áudio disponível */ }
}

export const som = {
  clique: () => tom(660, 0.04, 'triangle', 0.03),
  acerto: () => { tom(660, 0.09); tom(990, 0.12, 'sine', 0.06, 0.07); },
  erro: () => { tom(220, 0.14, 'triangle', 0.05); },
  virar: () => tom(520, 0.06, 'triangle', 0.035),
  xp: () => { tom(880, 0.06); tom(1175, 0.08, 'sine', 0.05, 0.05); },
  conclusao: () => { [523, 659, 784, 1046].forEach((f, i) => tom(f, 0.14, 'sine', 0.06, i * 0.09)); },
  avanco: () => { tom(587, 0.1); tom(880, 0.16, 'sine', 0.06, 0.1); },
};

export function confete() {
  if (reduzido()) return;
  const c = document.createElement('canvas');
  c.className = 'confete';
  c.setAttribute('aria-hidden', 'true');
  document.body.append(c);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const cores = ['#E8553E', '#5B45C2', '#0D6E80', '#F2B705', '#1C7A4C', '#E86A9A'];
  const ps = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 140, y: innerHeight * 0.32,
    vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 13 - 4,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
    w: 6 + Math.random() * 6, h2: 8 + Math.random() * 8, cor: cores[Math.floor(Math.random() * cores.length)],
  }));
  const ini = performance.now();
  (function quadro(t) {
    const dt = Math.min(2, 1);
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) {
      p.vy += 0.32 * dt; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.cor; g.fillRect(-p.w / 2, -p.h2 / 2, p.w, p.h2); g.restore();
    }
    if (t - ini < 2600) requestAnimationFrame(quadro); else c.remove();
  })(ini);
}

export function seloXP(valor, perto) {
  if (!valor) return;
  som.xp();
  const s = document.createElement('div');
  s.className = 'xp-selo';
  s.textContent = `+${valor} XP`;
  const r = perto?.getBoundingClientRect?.();
  s.style.left = `${r ? Math.min(innerWidth - 90, r.left + r.width / 2 - 30) : innerWidth / 2 - 30}px`;
  s.style.top = `${r ? Math.max(70, r.top - 10) : innerHeight / 2}px`;
  document.body.append(s);
  setTimeout(() => s.remove(), 1000);
}
