// All audio is synthesised with WebAudio, so there are no files to load.
const prefs = { sfx: true, music: false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('sla.sound') || '{}')); } catch {}
let ctx = null, musicTimer = null, beat = 0;

function audio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx ||= new AC();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, at, dur, type = 'triangle', vol = 0.18, slide) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
}
const SFX = {
  dice: () => { for (let i = 0; i < 9; i++) tone(180 + Math.random() * 320, i * 0.07, 0.04, 'square', 0.1); },
  step: () => tone(520, 0, 0.07, 'sine', 0.14, 700),
  ladder: () => [392, 494, 587, 698, 784, 988, 1175].forEach((f, i) => tone(f, i * 0.11, 0.18)),
  snake: () => { tone(700, 0, 1.2, 'sawtooth', 0.14, 90); for (let i = 0; i < 12; i++) tone(3000 + Math.random() * 3000, i * 0.04, 0.05, 'square', 0.015); },
  win: () => { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.16, 0.35, 'square', 0.1)); },
  turn: () => { tone(660, 0, 0.12); tone(880, 0.12, 0.2); },
  click: () => tone(320, 0, 0.05, 'sine', 0.08),
};
export const play = (name) => { if (prefs.sfx) SFX[name]?.(); };

function music() {
  clearInterval(musicTimer);
  if (!prefs.music) return;
  const tune = [262, 330, 392, 330, 294, 349, 440, 349, 330, 392, 494, 392, 294, 349, 392, 294];
  musicTimer = setInterval(() => {
    if (document.hidden || !ctx) return;
    tone(tune[beat % tune.length], 0, 0.32, 'sine', 0.045);
    if (beat % 4 === 0) tone(tune[beat % tune.length] / 2, 0, 0.9, 'triangle', 0.05);
    beat++;
  }, 340);
}
export function toggle(key) {
  prefs[key] = !prefs[key];
  try { localStorage.setItem('sla.sound', JSON.stringify(prefs)); } catch {}
  audio(); music();
  return prefs[key];
}
export const soundPrefs = () => ({ ...prefs });
// Browsers only allow audio after a user gesture.
window.addEventListener('pointerdown', () => { audio(); music(); }, { once: true });
