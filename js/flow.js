import { formatNumber } from "./data.js";

export const FONT = 'Onest, "Helvetica Neue", Arial, sans-serif';
export const THEMES = {
  day: {
    ground: "#e3efe9", ink: "#10241f", soft: "#48605a", line: "#bdd2c8", plain: "#7f9a91", band: 0.36,
    tones: ["#d3202f", "#e3a81c", "#6a4fb3", "#ef8590", "#2f7fb8", "#7d3f2a", "#2e7f6a", "#6d7f89"],
  },
  night: {
    ground: "#0c2a25", ink: "#e9f4ef", soft: "#a3c0b6", line: "#2a5549", plain: "#7ba194", band: 0.34,
    tones: ["#ff4a50", "#f6c64f", "#a68ce8", "#ffa3a8", "#5fb2e6", "#c98563", "#59b89c", "#a3b3b5"],
  },
};
const NODE = 12;

export const mix = (a, b, t) => {
  const part = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
};
export const toneOf = (theme, tone) => (tone < 0 ? theme.plain : theme.tones[tone]);

// Works out which stage carries the colours, and who feeds whom.
export const readShape = ({ nodes, links }) => {
  const stages = Math.max(...nodes.map((n) => n.stage)) + 1;
  const hub = stages > 2 ? Math.floor(stages / 2) : 0;
  const into = nodes.map((_, i) => links.flatMap((l, k) => (l.to === i ? [k] : [])));
  const outof = nodes.map((_, i) => links.flatMap((l, k) => (l.from === i ? [k] : [])));
  let next = 0;
  const tone = nodes.map((n) => (n.stage === hub ? next++ % 8 : -1));
  const linkTone = links.map(() => -1);
  for (const i of nodes.map((_, k) => k).sort((a, b) => nodes[a].stage - nodes[b].stage)) {
    for (const k of into[i]) linkTone[k] = nodes[i].stage <= hub ? tone[i] : tone[links[k].from];
    const shades = new Set(into[i].map((k) => linkTone[k]));
    if (nodes[i].stage > hub && shades.size === 1) [tone[i]] = shades;
  }
  const all = nodes.map((_, i) => i);
  const crowd = Math.max(...Array.from({ length: stages }, (_, s) => nodes.filter((n) => n.stage === s).length));
  return { stages, hub, into, outof, tone, linkTone, crowd, starts: all.filter((i) => !into[i].length), ends: all.filter((i) => !outof[i].length) };
};

export const add = (values, keys) => keys.reduce((sum, k) => sum + values[k], 0);
export const through = (shape, values, i) => Math.max(add(values, shape.into[i]), add(values, shape.outof[i]));

// The slices that make up one node, or the whole flow when nothing is picked.
export const partsOf = ({ nodes, links }, shape, picked) => {
  const { hub, into, outof, tone, linkTone, ends } = shape;
  if (picked === null) {
    const parts = nodes.flatMap((n, i) =>
      n.stage === hub || (n.stage < hub && ends.includes(i)) ? [{ name: n.name, tone: tone[i], links: hub ? into[i] : outof[i] }] : []);
    const past = links.flatMap((l, k) => (nodes[l.from].stage < hub && nodes[l.to].stage > hub ? [k] : []));
    return past.length ? [...parts, { name: "Everything else", tone: -1, links: past }] : parts;
  }
  const inward = nodes[picked].stage > hub || !outof[picked].length;
  return (inward ? into : outof)[picked].map((k) => ({ name: nodes[inward ? links[k].from : links[k].to].name, tone: linkTone[k], links: [k] }));
};

export const partColors = (theme, parts) => {
  const same = parts.length > 1 && new Set(parts.map((p) => p.tone)).size === 1;
  return parts.map((p, i) => (same ? mix(toneOf(theme, p.tone), theme.ground, (i / parts.length) * 0.75) : toneOf(theme, p.tone)));
};

export const reach = ({ links }, shape, picked) => {
  if (picked === null) return null;
  const hit = new Set();
  const walk = (i, side, end) => shape[side][i].forEach((k) => {
    if (hit.has(k)) return;
    hit.add(k);
    walk(links[k][end], side, end);
  });
  walk(picked, "into", "from");
  walk(picked, "outof", "to");
  return hit;
};

const trim = (text, room, measure) => {
  if (measure(text) <= room) return text;
  let cut = text;
  while (cut.length > 1 && measure(`${cut}…`) > room) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
};

// shown: eased amounts, where the busiest period adds up to 1. actual: the real numbers for labels.
export const layoutFlow = ({ engine, model, shape, shown, actual, theme, width, height, measure, active }) => {
  const { nodes, links } = model;
  const narrow = width < 640;
  const names = nodes.map((n) => trim(n.name, narrow ? width * 0.3 : width * 0.2, measure));
  const side = (s) => (narrow ? 0 : Math.max(...nodes.map((n, i) => (n.stage === s ? measure(names[i]) : 0))) + 14);
  const left = side(0);
  const right = width - side(shape.stages - 1);
  const xOf = (s) => left + (s * (right - left - NODE)) / Math.max(1, shape.stages - 1);
  const gap = shape.crowd > 1 ? Math.min(narrow ? 24 : 28, (height * 0.42) / (shape.crowd - 1)) : 0;
  const gaps = gap * (shape.crowd - 1);
  const full = Math.min(1, add(shown, shape.starts.flatMap((i) => shape.outof[i])));
  const tall = gaps + (height - gaps) * full;
  const top = (height - tall) / 2;
  const out = engine.flow(
    Uint32Array.from(links, (l) => l.from), Uint32Array.from(links, (l) => l.to), Uint32Array.from(nodes, (n) => n.stage),
    Float64Array.from(shown), tall, gap,
  );
  const lanes = new Float64Array(links.length * 5);
  const bands = links.map((l, k) => {
    const x0 = xOf(nodes[l.from].stage) + NODE;
    const x1 = xOf(nodes[l.to].stage);
    const y0 = out.bands[k * 3] + top;
    const y1 = out.bands[k * 3 + 1] + top;
    const thick = out.bands[k * 3 + 2];
    lanes.set([x0, y0, x1, y1, thick], k * 5);
    const a = x0 + (x1 - x0) / 3;
    const b = x1 - (x1 - x0) / 3;
    const n = (v) => v.toFixed(2);
    // Control points at thirds trace the same curve the drift kernel moves along.
    const d = `M${n(x0)} ${n(y0)}C${n(a)} ${n(y0)} ${n(b)} ${n(y1)} ${n(x1)} ${n(y1)}V${n(y1 + thick)}C${n(b)} ${n(y1 + thick)} ${n(a)} ${n(y0 + thick)} ${n(x0)} ${n(y0 + thick)}Z`;
    return { d, thick, color: toneOf(theme, shape.linkTone[k]), on: !active || active.has(k) };
  });
  const boxes = nodes.map((n, i) => ({
    x: xOf(n.stage), y: out.nodes[i * 4] + top, w: NODE, h: Math.max(1.5, out.nodes[i * 4 + 1]),
    color: shape.tone[i] < 0 ? theme.ink : toneOf(theme, shape.tone[i]),
    on: !active || [...shape.into[i], ...shape.outof[i]].some((k) => active.has(k)),
  }));
  const last = new Map();
  let two = !narrow;
  nodes.forEach((n, i) => {
    const y = boxes[i].y + boxes[i].h / 2;
    if (last.has(n.stage) && y - last.get(n.stage) < 34) two = false;
    last.set(n.stage, y);
  });
  last.clear();
  const labels = nodes.flatMap((n, i) => {
    const { x, y: boxY, h, on } = boxes[i];
    const y = boxY + h / 2;
    if (last.has(n.stage) && y - last.get(n.stage) < 14) return [];
    last.set(n.stage, y);
    const end = n.stage === shape.stages - 1;
    const before = narrow ? end : n.stage === 0;
    return [{ x: before ? x - 9 : x + NODE + 9, y, align: before ? "right" : "left", name: names[i], value: two ? formatNumber(through(shape, actual, i)) : "", on }];
  });
  return { bands, lanes, boxes, labels, width, height };
};

const pick = (shown) => {
  let left = Math.random() * shown.reduce((a, b) => a + b, 0);
  for (let k = 0; k < shown.length; k += 1) {
    left -= shown[k];
    if (left < 0) return k;
  }
  return shown.length - 1;
};

export const makeCells = (count, shown) => {
  const ride = new Float64Array(count * 2);
  const riding = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) {
    ride[i * 2] = Math.random();
    ride[i * 2 + 1] = 0.12 + Math.random() * 0.76;
    riding[i] = pick(shown);
  }
  return { ride, riding, pace: Float64Array.from({ length: count }, () => 0.75 + Math.random() * 0.5), at: new Float64Array(count * 2) };
};

export const moveCells = (engine, cells, shown, lanes, dt) => {
  const { ride, riding, pace, at } = cells;
  if (dt) {
    for (let i = 0; i < riding.length; i += 1) {
      ride[i * 2] += dt * 0.00017 * pace[i];
      if (ride[i * 2] <= 1) continue;
      ride[i * 2] %= 1;
      riding[i] = pick(shown);
    }
  }
  engine.drift(ride, riding, lanes, at);
};

const sprites = new Map();
// A red cell seen from above: a full rim with a paler dip in the middle.
export const sprite = (color, ground) => {
  const key = color + ground;
  if (!sprites.has(key)) {
    const c = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
    const g = c.getContext("2d");
    const fill = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    fill.addColorStop(0, mix(color, ground, 0.5));
    fill.addColorStop(0.36, mix(color, ground, 0.32));
    fill.addColorStop(0.66, color);
    fill.addColorStop(1, mix(color, "#200008", 0.12));
    g.fillStyle = fill;
    g.beginPath();
    g.arc(32, 32, 31, 0, Math.PI * 2);
    g.fill();
    sprites.set(key, c);
  }
  return sprites.get(key);
};

const cellSize = (thick) => Math.max(0.9, Math.min(4.6, thick * 0.3));

export const paintFlow = (g, scene, theme, cells, reveal = 1) => {
  g.save();
  if (reveal < 1) {
    g.beginPath();
    g.rect(0, -20, scene.width * reveal, scene.height + 40);
    g.clip();
  }
  for (const band of scene.bands) {
    g.globalAlpha = band.on ? theme.band : 0.08;
    g.fillStyle = band.color;
    g.fill(new Path2D(band.d));
  }
  cells.riding.forEach((k, i) => {
    const band = scene.bands[k];
    if (band.thick < 0.6) return;
    g.globalAlpha = band.on ? 1 : 0.1;
    const r = cellSize(band.thick);
    g.drawImage(sprite(band.color, theme.ground), cells.at[i * 2] - r, cells.at[i * 2 + 1] - r, r * 2, r * 2);
  });
  for (const box of scene.boxes) {
    g.globalAlpha = box.on ? 1 : 0.25;
    g.fillStyle = box.color;
    g.beginPath();
    g.roundRect(box.x, box.y, box.w, box.h, Math.min(4, box.h / 2));
    g.fill();
  }
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = 4;
  g.strokeStyle = theme.ground;
  for (const { x, y, align, name, value, on } of scene.labels) {
    g.globalAlpha = on ? 1 : 0.4;
    g.textAlign = align;
    const line = (text, weight, at, fill) => {
      g.font = `${weight} 14px ${FONT}`;
      g.strokeText(text, x, at);
      g.fillStyle = fill;
      g.fillText(text, x, at);
    };
    line(name, 600, value ? y - 8 : y, theme.ink);
    if (value) line(value, 400, y + 10, theme.ink);
  }
  g.restore();
};

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export const flowSvg = (scene, theme, cells, title, left, top, width, height) => {
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="Onest, Helvetica, Arial, sans-serif" font-size="14">`,
    `<title>${escape(title)}</title><rect width="${width}" height="${height}" fill="${theme.ground}"/>`,
    `<text x="${left}" y="58" font-size="34" font-weight="800" fill="${theme.ink}">${escape(title)}</text><g transform="translate(${left} ${top})">`,
  ];
  for (const b of scene.bands) out.push(`<path d="${b.d}" fill="${b.color}" fill-opacity="${b.on ? theme.band : 0.08}"/>`);
  cells.riding.forEach((k, i) => {
    const b = scene.bands[k];
    if (b.thick >= 0.6 && b.on) out.push(`<circle cx="${cells.at[i * 2].toFixed(1)}" cy="${cells.at[i * 2 + 1].toFixed(1)}" r="${cellSize(b.thick).toFixed(1)}" fill="${b.color}"/>`);
  });
  for (const b of scene.boxes) out.push(`<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w}" height="${b.h.toFixed(1)}" rx="3" fill="${b.color}" opacity="${b.on ? 1 : 0.25}"/>`);
  for (const l of scene.labels) {
    const at = (text, y, weight) => `<text x="${l.x.toFixed(1)}" y="${(y + 5).toFixed(1)}" font-weight="${weight}" text-anchor="${l.align === "right" ? "end" : "start"}" fill="${theme.ink}" stroke="${theme.ground}" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${escape(text)}</text>`;
    out.push(at(l.name, l.value ? l.y - 8 : l.y, 600), l.value ? at(l.value, l.y + 10, 400) : "");
  }
  return `${out.join("\n")}\n</g></svg>`;
};
