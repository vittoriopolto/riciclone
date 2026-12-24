const COLORS = ["#fbf1dc", "#e3b04b", "#c42b33", "#fbf1dc", "#1d7a5c"];
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

function fit(canvas) {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
  }
  const g = canvas.getContext("2d");
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

function gift(g, x, y, size, angle, color) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.fillStyle = color; g.fillRect(-size / 2, -size / 2, size, size);
  g.fillStyle = color === "#e3b04b" ? "#a81c26" : "#e3b04b";
  g.fillRect(-size * 0.1, -size / 2, size * 0.2, size);
  g.fillRect(-size / 2, -size * 0.1, size, size * 0.2);
  g.restore();
}

/** Imbuto di nastri con pacchetti in orbita. `power` (0-1) ne decide foga e ampiezza. */
export class Cyclone {
  constructor(canvas) {
    this.canvas = canvas;
    this.power = 0.5; this.now = 0.5; this.angle = 0; this.frame = 0;
    this.gifts = Array.from({ length: 12 }, (_, i) => ({
      level: (i + 0.6) / 12, phase: i * 2.4, speed: 0.7 + (i % 4) * 0.15, color: COLORS[i % COLORS.length],
    }));
  }
  start() {
    if (this.frame) return;
    let before = performance.now();
    const loop = (t) => {
      const dt = Math.min(0.05, (t - before) / 1000); before = t;
      this.now += (this.power - this.now) * Math.min(1, dt * 4);
      this.angle += dt * (calm ? 0.6 : 1.2 + this.now * 11);
      this.draw();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }
  stop() { cancelAnimationFrame(this.frame); this.frame = 0; }
  clear() { this.stop(); fit(this.canvas); }
  // Area (rispetto allo schermo) in cui sta l'imbuto.
  place(box) { this.box = box; }
  draw() {
    const { g, w, h } = fit(this.canvas);
    const box = this.box || { left: 0, top: 0, width: w, height: h };
    const cx = box.left + box.width / 2, p = this.now;
    const top = box.top + box.height * 0.1, tall = box.height * 0.84;
    const wide = Math.min(box.width * 0.5, tall * 0.62) * (0.5 + 0.5 * p);
    const at = (level) => {
      const sway = Math.sin(this.angle * 0.35 + level * 3) * wide * 0.12 * (1 - level * 0.4);
      const r = wide * (0.1 + 0.9 * Math.pow(level, 1.35));
      return { x: cx + sway, y: top + tall * (1 - level), rx: r, ry: r * 0.24 };
    };
    const layers = 17;
    const ribbons = (front) => {
      for (let i = 0; i < layers; i++) {
        const level = (i + 0.5) / layers, o = at(level);
        const a = this.angle * (1.5 - level * 0.6) + i * 1.9, length = 3.2 + 1.4 * p;
        g.strokeStyle = COLORS[i % COLORS.length];
        g.lineWidth = (5 + 15 * level) * (0.7 + 0.5 * p) * Math.min(1, tall / 420); g.lineCap = "butt";
        // Metà davanti e metà dietro ai pacchetti.
        for (let s = 0; s < 24; s++) {
          const from = a + (length * s) / 24;
          if (Math.sin(from + length / 48) > 0 !== front) continue;
          g.globalAlpha = (front ? 1 : 0.42) * (0.25 + (0.75 * s) / 23);
          g.beginPath(); g.ellipse(o.x, o.y, o.rx, o.ry, 0, from, from + length / 24 + 0.004); g.stroke();
        }
      }
      g.globalAlpha = 1;
    };
    const gifts = (front) => {
      for (const it of this.gifts) {
        const a = this.angle * it.speed + it.phase;
        if (Math.sin(a) > 0 !== front) continue;
        const o = at(it.level);
        gift(g, o.x + Math.cos(a) * o.rx * 1.22, o.y + Math.sin(a) * o.ry * 1.5,
          (13 + 15 * it.level) * Math.min(1, 0.3 + tall / 600) * (front ? 1 : 0.75), a * 0.6, it.color);
      }
    };
    ribbons(false); gifts(false); ribbons(true); gifts(true);
  }
}

/** Esplosione di pacchetti e coriandoli che si avvita su sé stessa. Restituisce come fermarla. */
export function burst(canvas, x, y) {
  if (calm) return () => {};
  const bits = Array.from({ length: 110 }, (_, i) => ({
    a: Math.random() * 7, v: 260 + Math.random() * 620, spin: (Math.random() - 0.5) * 12,
    size: i % 5 ? 6 + Math.random() * 8 : 20 + Math.random() * 14, color: COLORS[i % COLORS.length], gift: i % 5 === 0,
  }));
  const begin = performance.now();
  let frame = 0;
  const loop = (now) => {
    const t = (now - begin) / 1000, { g, h } = fit(canvas);
    if (t > 4) return;
    for (const b of bits) {
      const r = b.v * (1 - Math.exp(-2.4 * t)) * 0.75, a = b.a + 1.5 * (1 - Math.exp(-1.6 * t));
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r + h * 0.16 * t * t;
      if (b.gift) gift(g, px, py, b.size, b.spin * t, b.color);
      else {
        g.save(); g.translate(px, py); g.rotate(b.spin * t); g.scale(1, Math.cos(b.spin * t * 1.7));
        g.fillStyle = b.color; g.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2); g.restore();
      }
    }
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(frame); fit(canvas); };
}
