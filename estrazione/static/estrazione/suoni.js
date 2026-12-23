// Suoni sintetizzati: niente file audio da caricare.
let ctx = null, noise = null;
let on = true;
try { on = localStorage.getItem("suoni") !== "no"; } catch {}

export const isOn = () => on;
export function toggle() {
  on = !on;
  try { localStorage.setItem("suoni", on ? "si" : "no"); } catch {}
  return on;
}

// Va chiamata dentro un tocco, altrimenti iOS non fa partire l'audio.
export function unlock() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!ctx) {
    ctx = new Ctx();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  ctx.resume();
}

function envelope(volume, seconds, at = ctx.currentTime) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  gain.connect(ctx.destination);
  return gain;
}

function hiss(type, frequency, volume, seconds) {
  const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
  source.buffer = noise;
  filter.type = type; filter.frequency.value = frequency;
  source.connect(filter).connect(envelope(volume, seconds));
  source.start(0, Math.random() * 0.4); source.stop(ctx.currentTime + seconds);
}

function tone(type, from, to, volume, seconds, at = ctx.currentTime) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
  osc.connect(envelope(volume, seconds, at));
  osc.start(at); osc.stop(at + seconds);
}

// slow va da 0 (veloce, colpo secco) a 1 (lento, colpo pieno).
export function tac(slow) {
  if (!on || !ctx) return;
  hiss("bandpass", 2300 - 1100 * slow, 0.5 + 0.4 * slow, 0.035 + 0.04 * slow);
  tone("triangle", 520 - 260 * slow, 150, 0.25 + 0.3 * slow, 0.05 + 0.07 * slow);
}

export function sbam() {
  if (!on || !ctx) return;
  tone("sine", 170, 34, 1, 0.9);
  tone("square", 90, 40, 0.25, 0.25);
  hiss("lowpass", 1400, 1, 0.5);
  [784, 988, 1175, 1568].forEach((f, i) => {
    const at = ctx.currentTime + 0.35 + i * 0.09;
    tone("sine", f, f * 0.999, 0.16, 1.4, at);
    tone("sine", f * 2.76, f * 2.75, 0.05, 0.6, at);
  });
}
