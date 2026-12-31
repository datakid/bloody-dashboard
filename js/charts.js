import { formatNumber } from "./data.js";
import { FONT, sprite } from "./flow.js";

export const fit = (canvas) => {
  const { clientWidth: width, clientHeight: height } = canvas;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  const g = canvas.getContext("2d");
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, width, height);
  return { g, width, height };
};

export const niceTop = (high) => {
  if (!(high > 0)) return 1;
  const unit = 10 ** Math.floor(Math.log10(high));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * unit).find((v) => v >= high) ?? 10 * unit;
};

const PAD = { left: 48, right: 16, top: 12, bottom: 26 };
export const periodAt = (x, width, count) =>
  Math.max(0, Math.min(count - 1, Math.round(((x - PAD.left) / (width - PAD.left - PAD.right)) * (count - 1))));

// rows: one list of amounts per part, one amount per period.
export const drawTrend = (canvas, { engine, theme, rows, colors, periods, period }) => {
  const { g, width, height } = fit(canvas);
  if (!width) return;
  const count = periods.length;
  const base = height - PAD.bottom;
  const running = new Float64Array(count);
  const tops = rows.map((row) => Float64Array.from(row, (v, i) => (running[i] += v)));
  const top = niceTop(engine.summary(running).max);
  const y = (v) => base - (v / top) * (base - PAD.top);
  const x = (i) => PAD.left + (i * (width - PAD.left - PAD.right)) / (count - 1);
  g.font = `400 12px ${FONT}`;
  g.textBaseline = "middle";
  g.textAlign = "right";
  for (const v of [0, top / 2, top]) {
    g.fillStyle = theme.soft;
    g.fillText(formatNumber(v), PAD.left - 10, y(v));
    g.fillStyle = theme.line;
    g.fillRect(PAD.left, y(v), width - PAD.left - PAD.right, 1);
  }
  const steps = Math.max(2, Math.ceil(240 / count));
  for (let p = rows.length - 1; p >= 0; p -= 1) {
    const curve = engine.smooth(tops[p], steps);
    g.beginPath();
    g.moveTo(x(0), base);
    curve.forEach((v, i) => g.lineTo(x(i / steps), y(v)));
    g.lineTo(x(count - 1), base);
    g.closePath();
    g.fillStyle = colors[p];
    g.fill();
    g.strokeStyle = theme.ground;
    g.lineWidth = 1.5;
    g.stroke();
  }
  g.textAlign = "center";
  const widest = Math.max(...periods.map((p) => g.measureText(p).width)) + 12;
  const every = Math.max(1, Math.ceil((widest * count) / (width - PAD.left - PAD.right)));
  periods.forEach((name, i) => {
    if (i !== period && (i % every || (period >= 0 && Math.abs(i - period) < every))) return;
    g.fillStyle = i === period ? theme.ink : theme.soft;
    g.font = `${i === period ? 700 : 400} 12px ${FONT}`;
    g.fillText(name, x(i), height - 10);
  });
  if (period < 0) return;
  g.fillStyle = theme.ink;
  g.fillRect(x(period) - 1, PAD.top - 6, 2, base - PAD.top + 6);
  g.beginPath();
  g.arc(x(period), y(running[period]), 6, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = theme.ground;
  g.lineWidth = 2;
  g.stroke();
};

// A hundred cells, settled once by the pack kernel and listed from the bottom up.
export const settle = (engine) => {
  const radii = Float64Array.from({ length: 100 }, (_, i) => 0.92 + ((i * 37) % 17) / 100);
  const at = new Float64Array(200);
  for (let i = 0; i < 100; i += 1) {
    const r = 1.62 * Math.sqrt(i + 0.5);
    at[i * 2] = Math.cos(i * 2.39996) * r;
    at[i * 2 + 1] = Math.sin(i * 2.39996) * r;
  }
  engine.pack(radii, at, 80);
  return Array.from(radii, (r, i) => ({ r, x: at[i * 2], y: at[i * 2 + 1] })).sort((a, b) => b.y - a.y);
};

export const drawDish = (canvas, { theme, cells, counts, colors }) => {
  const { g, width, height } = fit(canvas);
  const edge = Math.max(...cells.map((c) => Math.hypot(c.x, c.y) + c.r));
  const scale = Math.min(width, height) / 2 / edge;
  const paint = counts.flatMap((n, i) => Array(n).fill(colors[i]));
  cells.forEach((c, i) => {
    const r = c.r * scale * 0.96;
    g.drawImage(sprite(paint[i] ?? theme.line, theme.ground), width / 2 + c.x * scale - r, height / 2 + c.y * scale - r, r * 2, r * 2);
  });
};
