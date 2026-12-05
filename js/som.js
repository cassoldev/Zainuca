// Sons gerados no navegador (sem arquivos), como no Carteado da ZAI.
const CHAVE = 'sinuca-mudo';
export function mudo() {
  try { return localStorage.getItem(CHAVE) === '1'; } catch { return false; }
}
export function alternarMudo() {
  try { localStorage.setItem(CHAVE, mudo() ? '0' : '1'); } catch { /* sem armazenamento: vale só até recarregar */ }
}

let ctx = null;
function ac() {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch { return null; }
}

// Estalo curto: ruído filtrado com envelope rápido.
function estalo(freq, vol, dur, q = 1) {
  const c = ac();
  if (!c || mudo() || vol < 0.01) return;
  const t = c.currentTime;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  buf.getChannelData(0).forEach((_, i, d) => { d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; });
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(c.destination);
  src.start(t);
}

export const somBola = (v) => estalo(3200, 0.9 * v, 0.05, 0.8);
export const somTabela = (v) => estalo(260, 1.4 * v, 0.12, 0.7);
export const somTaco = (v) => estalo(1800, 0.3 + 0.6 * v, 0.04, 1.2);
export function somCacapa() {
  estalo(180, 0.9, 0.25, 0.5);
  setTimeout(() => estalo(420, 0.4, 0.12, 2), 90);
}

// Sininho de dois tons: avisa que é a sua vez.
export function sininho() {
  const c = ac();
  if (!c || mudo()) return;
  const t = c.currentTime;
  [660, 880].forEach((f, i) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + i * 0.16);
    g.gain.exponentialRampToValueAtTime(0.2, t + i * 0.16 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.35);
    o.connect(g); g.connect(c.destination);
    o.start(t + i * 0.16);
    o.stop(t + i * 0.16 + 0.4);
  });
}
