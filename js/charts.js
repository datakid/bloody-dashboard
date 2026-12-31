import { clamp, css, mix, shade } from "./paint.js";
import { formatNumber } from "./data.js";
import { Space } from "./space.js";

const TAU = Math.PI * 2;
const ease = (t) => 1 - (1 - clamp(t)) ** 4;
const grow = (c, order, spread = 0.45) => ease((c.intro - order * spread) / (1 - spread));
const short = (s, max) => (s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s);

export const niceScale = (min, max, count = 4) => {
  let lo = Math.min(0, min);
  let hi = Math.max(0, max);
  if (lo === hi) hi = lo + 1;
  const rough = (hi - lo) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= rough * 0.999) * power;
  lo = Math.floor(lo / step + 1e-9) * step;
  hi = Math.ceil(hi / step - 1e-9) * step;
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => Number((lo + i * step).toPrecision(12)));
  return { lo, hi, ticks, of: (v) => (v - lo) / (hi - lo) };
};

const bounds = (c) => {
  const s = c.engine.summary(Float64Array.from(c.data.series.flatMap((x) => x.values)));
  return niceScale(s.min, s.max);
};

const every = (count, width, labels) => {
  const longest = Math.min(12, Math.max(...labels.map((l) => l.length)));
  return Math.max(1, Math.ceil((count * (longest * 7.2 + 12)) / width));
};

const shown = (i, step, selected, count) => i === selected || (i % step === 0 && (Math.abs(i - selected) >= step || step === 1) && i < count);

const vials = (scene, c) => {
  const { labels } = c.data;
  const { values } = c.data.series[c.sel.series];
  const n = values.length;
  const scale = niceScale(0, Math.max(...values));
  const { x, y, w, h } = c.frame;
  const left = c.mini ? x : x + 46;
  const wide = c.mini ? w : w - 46;
  const bottom = c.mini ? y + h : y + h - 34;
  const top = c.mini ? y : y + 26;
  const tall = bottom - top;
  if (!c.mini) {
    for (const t of scale.ticks) {
      const ty = bottom - scale.of(t) * tall;
      scene.line(left, ty, x + w, ty, { stroke: css(c.theme.line), width: 1 });
      scene.text(left - 12, ty + 4, formatNumber(t), { align: "end", size: 12, fill: css(c.theme.soft) });
    }
  }
  const slot = wide / n;
  const tube = Math.min(slot * 0.68, 84);
  const step = every(n, wide, labels);
  values.forEach((v, r) => {
    const heat = c.heat(r, c.sel.series);
    const color = mix(c.theme.tones[0], c.theme.red, heat);
    const x0 = left + slot * (r + 0.5) - tube / 2;
    const x1 = x0 + tube;
    const g = grow(c, r / n);
    const level = bottom - scale.of(v) * tall * g;
    const round = Math.min(tube * 0.22, 14);
    const glass = `M${x0} ${top}V${bottom - round}Q${x0} ${bottom} ${x0 + round} ${bottom}H${x1 - round}Q${x1} ${bottom} ${x1} ${bottom - round}V${top}`;
    const hit = { row: r, series: c.sel.series };
    scene.path(`${glass}Z`, { fill: css(c.theme.glass), alpha: 0.32, hit });
    const filled = bottom - level;
    if (filled > 0.5) {
      const wave = Math.min(tube * 0.12, filled * 0.4) * Math.sin(g * 16 + r) * (1 - g);
      const bend = Math.min(round, filled);
      scene.path(
        `M${x0} ${level + wave}C${x0 + tube * 0.33} ${level - wave * 2} ${x0 + tube * 0.66} ${level + wave * 2} ${x1} ${level - wave}V${bottom - bend}Q${x1} ${bottom} ${x1 - round} ${bottom}H${x0 + round}Q${x0} ${bottom} ${x0} ${bottom - bend}Z`,
        {
          hit,
          fill: { x1: x0, y1: 0, x2: x1, y2: 0, stops: [[0, shade(color, -0.22)], [0.24, shade(color, 0.16)], [0.5, color], [1, shade(color, -0.3)]] },
        },
      );
      if (tube > 12 && filled > tube * 0.6) {
        scene.line(x0 + tube * 0.22, level + tube * 0.24, x0 + tube * 0.22, bottom - tube * 0.26, {
          stroke: css(shade(color, 0.7)), width: Math.max(1.5, tube * 0.06), alpha: 0.5,
        });
      }
    }
    scene.path(glass, { stroke: css(mix(c.theme.line, c.theme.soft, 0.3)), width: c.mini ? 0.6 : 1.2 });
    if (c.mini) return;
    const chosen = r === c.sel.row;
    if (chosen || slot > 46) {
      scene.text(x0 + tube / 2, level - 10, formatNumber(v * g), {
        align: "middle", size: chosen ? 17 : 13, weight: chosen ? 800 : 600, font: chosen ? "display" : "body",
        fill: css(mix(c.theme.ink, c.theme.red, heat)), halo: css(c.theme.ground), alpha: g,
      });
    }
    if (shown(r, step, c.sel.row, n)) {
      scene.text(x0 + tube / 2, bottom + 24, short(labels[r], 14), {
        align: "middle", weight: chosen ? 700 : 500, fill: css(chosen ? c.theme.ink : c.theme.soft),
      });
    }
  });
};

const pulse = (scene, c) => {
  const { labels, series } = c.data;
  const n = labels.length;
  const scale = bounds(c);
  const { x, y, w, h } = c.frame;
  const left = c.mini ? x : x + 46;
  const wide = c.mini ? w : w - 46 - Math.min(130, w * 0.2);
  const bottom = c.mini ? y + h : y + h - 34;
  const top = c.mini ? y + 4 : y + 16;
  const Y = (v) => bottom - scale.of(v) * (bottom - top);
  const X = (r) => left + (n === 1 ? wide / 2 : (r / (n - 1)) * wide);
  if (!c.mini) {
    for (const t of scale.ticks) {
      scene.line(left, Y(t), left + wide, Y(t), { stroke: css(t === 0 ? c.theme.soft : c.theme.line), width: 1 });
      scene.text(left - 12, Y(t) + 4, formatNumber(t), { align: "end", size: 12, fill: css(c.theme.soft) });
    }
    const step = every(n, wide, labels);
    labels.forEach((label, r) => {
      if (!shown(r, step, c.sel.row, n)) return;
      scene.text(X(r), bottom + 24, short(label, 14), {
        align: "middle", weight: r === c.sel.row ? 700 : 500, fill: css(r === c.sel.row ? c.theme.ink : c.theme.soft),
      });
    });
    scene.line(X(c.sel.row), top, X(c.sel.row), bottom, { stroke: css(c.theme.soft), width: 1, alpha: 0.55 });
    labels.forEach((_, r) => {
      const half = n === 1 ? wide / 2 : wide / (n - 1) / 2;
      scene.poly([X(r) - half, top, X(r) + half, top, X(r) + half, bottom, X(r) - half, bottom], { fill: "rgba(0,0,0,0)", hit: { row: r, series: c.sel.series } });
    });
  }
  const detail = n > 1 ? clamp(Math.round(240 / (n - 1)), 2, 24) : 1;
  const order = series.map((_, i) => i).sort((a, b) => (a === c.sel.series) - (b === c.sel.series));
  const ends = [];
  for (const s of order) {
    const heat = c.warmth(s);
    const color = mix(c.theme.tones[s], c.theme.red, heat);
    const smooth = c.engine.surface(Float64Array.from(series[s].values), n, 1, detail, 1);
    const visible = Math.max(1, Math.round((smooth.length - 1) * ease(c.intro))) + 1;
    const line = [];
    for (let i = 0; i < Math.min(visible, smooth.length); i += 1) {
      line.push(n === 1 ? X(0) : left + (i / (smooth.length - 1)) * wide, Y(smooth[i]));
    }
    const endX = line.at(-2);
    const endY = line.at(-1);
    if (heat > 0.01 && line.length > 2) {
      scene.poly([...line, endX, Y(0), line[0], Y(0)], {
        alpha: heat,
        fill: { x1: 0, y1: Y(scale.hi), x2: 0, y2: Y(scale.lo), stops: [[0, color, 0.34], [clamp(1 - scale.of(0)), color, 0.02], [1, color, scale.lo < 0 ? 0.3 : 0.02]] },
      });
    }
    if (line.length > 2) scene.poly(line, { open: true, stroke: css(color), width: (c.mini ? 1.2 : 2.6) + heat * (c.mini ? 1 : 2.8) });
    if (!c.mini) {
      const arrived = clamp((c.intro - 0.35) * 3);
      scene.disc(X(c.sel.row), Y(series[s].values[c.sel.row]), (4 + heat * 4) * arrived, {
        fill: css(color), stroke: css(c.theme.ground), width: 2.5, hit: { row: c.sel.row, series: s },
      });
      ends.push({ s, x: endX, y: endY, color });
    }
  }
  ends.sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => {
    if (i) e.y = Math.max(e.y, ends[i - 1].y + 17);
  });
  const spill = ends.length ? Math.max(0, ends.at(-1).y - bottom) : 0;
  for (const e of ends) {
    const chosen = e.s === c.sel.series;
    scene.text(e.x + 14, e.y + 5 - spill, short(series[e.s].name, 15), {
      size: chosen ? 15 : 13, weight: chosen ? 700 : 600, fill: css(mix(e.color, c.theme.ink, chosen ? 0 : 0.45)),
    });
  }
};

const cells = (scene, c) => {
  const { labels } = c.data;
  const { values } = c.data.series[c.sel.series];
  const order = values.map((_, i) => i).filter((i) => values[i] > 0).sort((a, b) => values[b] - values[a]);
  if (!order.length) return;
  const sum = order.reduce((t, i) => t + values[i], 0);
  const radii = Float64Array.from(order, (i) => Math.sqrt(values[i] / sum) * 1.02);
  const at = new Float64Array(order.length * 2);
  let filled = 0;
  order.forEach((_, i) => {
    const far = Math.sqrt(filled) * 1.15;
    at[i * 2] = Math.cos(i * 2.39996 + 0.4) * far;
    at[i * 2 + 1] = Math.sin(i * 2.39996 + 0.4) * far;
    filled += radii[i] ** 2;
  });
  const { x, y, w, h } = c.frame;
  const wideness = clamp((w / h - 1) * 0.02, 0, 0.024);
  c.engine.pack(radii, at, 90, 0.985, 0.985 - wideness);
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
  radii.forEach((r, i) => {
    minX = Math.min(minX, at[i * 2] - r);
    maxX = Math.max(maxX, at[i * 2] + r);
    minY = Math.min(minY, at[i * 2 + 1] - r);
    maxY = Math.max(maxY, at[i * 2 + 1] + r);
  });
  const zoom = Math.min(w / (maxX - minX), h / (maxY - minY));
  order.forEach((row, i) => {
    const heat = c.heat(row, c.sel.series);
    const color = mix(mix(c.theme.tones[0], c.theme.tones[3], i / order.length), c.theme.red, heat);
    const g = grow(c, i / order.length, 0.5);
    const r = Math.max(radii[i] * zoom * g - (c.mini ? 0.6 : 2), 0);
    const px = x + w / 2 + (at[i * 2] - (minX + maxX) / 2) * zoom * (0.7 + 0.3 * g);
    const py = y + h / 2 + (at[i * 2 + 1] - (minY + maxY) / 2) * zoom * (0.7 + 0.3 * g);
    scene.disc(px, py, r, {
      hit: { row, series: c.sel.series },
      fill: { radial: true, x: px, y: py, r, fx: px, fy: py, stops: [[0, shade(color, -0.24)], [0.42, shade(color, -0.12)], [0.74, shade(color, 0.12)], [0.9, color], [1, shade(color, -0.3)]] },
    });
    if (r > 6) {
      scene.path(`M${px - r * 0.62} ${py - r * 0.5}A${r * 0.8} ${r * 0.8} 0 0 1 ${px + r * 0.1} ${py - r * 0.79}`, {
        stroke: css(shade(color, 0.75)), width: Math.max(1, r * 0.045), alpha: 0.55,
      });
    }
    if (c.mini || r < 24) return;
    const size = clamp(r * 0.36, 12, 44);
    const paper = css([255, 250, 248]);
    scene.text(px, py + size * 0.2, formatNumber(values[row]), { align: "middle", size, weight: 800, font: "display", fill: paper, alpha: g });
    if (r > 34) {
      const small = clamp(r * 0.17, 11, 18);
      scene.text(px, py + size * 0.2 + small * 1.4, short(labels[row], Math.floor((r * 1.6) / (small * 0.55))), {
        align: "middle", size: small, weight: 600, fill: paper, alpha: g,
      });
    }
  });
};

const rings = (scene, c) => {
  const { labels } = c.data;
  const { values } = c.data.series[c.sel.series];
  const n = values.length;
  const max = Math.max(...values, 1e-9);
  const { x, y, w, h } = c.frame;
  const outer = Math.min(w, h) / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const inner = outer * 0.26;
  const band = (outer - inner) / n;
  const thick = band * 0.72;
  const arc = (r, turn) => {
    const a = -Math.PI / 2 + turn;
    return `M${cx} ${cy - r}A${r} ${r} 0 ${turn > Math.PI ? 1 : 0} 1 ${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r}`;
  };
  const sector = (r, turn) => {
    const a = -Math.PI / 2 + turn;
    const o = r + thick / 2;
    const i = r - thick / 2;
    const large = turn > Math.PI ? 1 : 0;
    return `M${cx} ${cy - o}A${o} ${o} 0 ${large} 1 ${cx + Math.cos(a) * o} ${cy + Math.sin(a) * o}L${cx + Math.cos(a) * i} ${cy + Math.sin(a) * i}A${i} ${i} 0 ${large} 0 ${cx} ${cy - i}Z`;
  };
  const full = TAU * 0.75;
  values.forEach((v, r) => {
    const radius = outer - band * (r + 0.5);
    const heat = c.heat(r, c.sel.series);
    const color = mix(mix(c.theme.tones[0], c.theme.tones[1], n > 1 ? r / (n - 1) : 0), c.theme.red, heat);
    const g = grow(c, r / n, 0.35);
    const turn = (v / max) * full * g;
    const hit = { row: r, series: c.sel.series };
    scene.path(sector(radius, full), { fill: css(mix(c.theme.ground, c.theme.line, 0.65)), hit });
    if (turn > 0.002) {
      scene.path(sector(radius, turn), {
        hit, fill: { x1: cx - outer, y1: cy - outer, x2: cx + outer, y2: cy + outer, stops: [[0, shade(color, 0.2)], [0.55, color], [1, shade(color, -0.26)]] },
      });
      if (thick > 5) scene.path(arc(radius + thick * 0.24, turn), { stroke: css(shade(color, 0.7)), width: Math.max(1, thick * 0.07), alpha: 0.4 });
    }
    if (c.mini || (band < 13 && r !== c.sel.row)) return;
    const chosen = r === c.sel.row;
    scene.text(cx - 12, cy - radius + 5, `${short(labels[r], 16)}  ${formatNumber(v)}`, {
      align: "end", size: clamp(band * 0.55, 12, 17), weight: chosen ? 800 : 500, fill: css(chosen ? c.theme.red : c.theme.ink), halo: css(c.theme.ground),
    });
  });
};

const BASE = -0.56;
const TALL = 1.2;

const room = (space, c, scale, hx, hz, rowX, seriesZ) => {
  if (c.mini) return;
  const { theme } = c;
  const farX = -space.nearX * hx;
  const farZ = -space.nearZ * hz;
  const nearX = -farX;
  const nearZ = -farZ;
  const floor = [space.at(-hx, BASE, -hz), space.at(hx, BASE, -hz), space.at(hx, BASE, hz), space.at(-hx, BASE, hz)];
  space.rail(floor, { fill: css(mix(theme.ground, theme.line, 0.42)) });
  for (const t of scale.ticks) {
    const y = BASE + scale.of(t) * TALL;
    space.rail([space.at(nearX, y, farZ), space.at(farX, y, farZ), space.at(farX, y, nearZ)], {
      open: true, stroke: css(t === 0 && scale.lo < 0 ? theme.soft : theme.line), width: 1,
    });
    if (t !== scale.lo) {
      space.tag(space.at(nearX, y, farZ), formatNumber(t), {
        dx: space.nearX * 9, dy: 4, align: space.nearX > 0 ? "start" : "end", size: 12, fill: css(theme.soft),
      });
    }
  }
  const { labels, series } = c.data;
  const step = every(labels.length, c.frame.w * 0.62, labels);
  labels.forEach((label, r) => {
    if (!shown(r, step, c.sel.row, labels.length)) return;
    const chosen = r === c.sel.row;
    space.tag(space.at(rowX(r), BASE, nearZ + space.nearZ * 0.1), short(label, 12), {
      dy: 12, align: "middle", weight: chosen ? 700 : 500, fill: css(chosen ? theme.ink : theme.soft),
    });
  });
  if (series.length > 1) {
    series.forEach((s, i) => {
      const chosen = i === c.sel.series;
      space.tag(space.at(nearX + space.nearX * 0.07, BASE, seriesZ(i)), short(s.name, 14), {
        dy: 6, align: space.nearX > 0 ? "start" : "end", weight: chosen ? 700 : 500, fill: css(chosen ? theme.ink : theme.soft),
      });
    });
  }
};

const callout = (space, c, x, y, z, lift = 14) => {
  if (c.mini) return;
  const value = c.data.series[c.sel.series].values[c.sel.row];
  space.tag(space.at(x, y, z), formatNumber(value), {
    dy: -lift, align: "middle", size: 22, weight: 800, font: "display", fill: css(c.theme.red), halo: css(c.theme.ground), alpha: clamp((c.intro - 0.5) * 3),
  });
};

const towers = (scene, c) => {
  const { labels, series } = c.data;
  const rows = labels.length;
  const deep = series.length;
  const cellX = Math.min(0.5, 2.7 / rows);
  const cellZ = Math.min(0.42, Math.max(cellX, 1.5 / deep));
  const hx = (rows * cellX) / 2 + 0.05;
  const hz = (deep * cellZ) / 2 + 0.05;
  const X = (r) => (r - (rows - 1) / 2) * cellX;
  const Z = (s) => (s - (deep - 1) / 2) * cellZ;
  const scale = bounds(c);
  const zero = BASE + scale.of(0) * TALL;
  const space = new Space(c);
  room(space, c, scale, hx, hz, X, Z);
  const sides = rows * deep > 160 || c.mini ? 4 : 18;
  series.forEach((s, z) => {
    s.values.forEach((v, r) => {
      const g = grow(c, (r / rows) * 0.75 + (z / deep) * 0.25);
      const y = zero + (scale.of(v) - scale.of(0)) * TALL * g;
      const color = mix(c.theme.tones[z], c.theme.red, c.heat(r, z));
      space.prism(X(r), Z(z), Math.min(cellX, cellZ) * 0.39, Math.min(zero, y), Math.max(zero, y) + 0.004, sides, color, { row: r, series: z });
      if (r === c.sel.row && z === c.sel.series) callout(space, c, X(r), Math.max(zero, y), Z(z));
    });
  });
  space.draw(scene);
};

const terrain = (scene, c) => {
  const { labels, series } = c.data;
  const rows = labels.length;
  const lone = series.length === 1;
  const deep = lone ? 2 : series.length;
  const source = Float64Array.from({ length: rows * deep }, (_, i) => series[lone ? 0 : Math.floor(i / rows)].values[i % rows]);
  const stepX = clamp(Math.round((c.mini ? 24 : 66) / Math.max(1, rows - 1)), 1, 22);
  const stepZ = clamp(Math.round((c.mini ? 9 : 27) / (deep - 1)), 1, 12);
  const heights = c.engine.surface(source, rows, deep, stepX, stepZ);
  const wide = (rows - 1) * stepX + 1;
  const long = (deep - 1) * stepZ + 1;
  const hx = 1.3;
  const hz = lone ? 0.35 : 0.78;
  const X = (r) => (r / (rows - 1)) * hx * 2 - hx;
  const Z = (s) => (lone ? 0 : (s / (deep - 1)) * hz * 2 - hz);
  const scale = bounds(c);
  const space = new Space(c);
  room(space, c, scale, hx, hz, X, Z);
  const zero = scale.of(0);
  const ids = Array.from(heights, (v, i) => {
    const px = (i % wide) / (wide - 1);
    const pz = Math.floor(i / wide) / (long - 1);
    const g = grow(c, (Math.abs(px - 0.5) + Math.abs(pz - 0.5)) * 0.9, 0.5);
    return space.at(px * hx * 2 - hx, BASE + (zero + (scale.of(v) - zero) * g) * TALL, pz * hz * 2 - hz);
  });
  const warm = (px, pz) => {
    const near = (key) => {
      const dx = (px - X(key.row)) / 0.27;
      const dz = lone ? 0 : (pz - Z(key.series)) / 0.27;
      return Math.exp(-(dx * dx + dz * dz));
    };
    return clamp(near(c.sel) * c.blend + near(c.was) * (1 - c.blend));
  };
  for (let j = 0; j < long - 1; j += 1) {
    for (let i = 0; i < wide - 1; i += 1) {
      const at = j * wide + i;
      const quad = [ids[at], ids[at + 1], ids[at + wide + 1], ids[at + wide]];
      const [a, b, d, e] = quad.map((id) => space.points[id * 3 + 1]);
      const rx = (b + d - a - e) / 2 / ((hx * 2) / (wide - 1));
      const rz = (e + d - a - b) / 2 / ((hz * 2) / (long - 1));
      const size = Math.hypot(rx, 1, rz);
      const level = clamp((heights[at] - scale.lo) / (scale.hi - scale.lo));
      const px = ((i + 0.5) / (wide - 1)) * hx * 2 - hx;
      const pz = ((j + 0.5) / (long - 1)) * hz * 2 - hz;
      const body = level < 0.5 ? mix(c.theme.pale, c.theme.tones[1], level * 2) : mix(c.theme.tones[1], c.theme.tones[0], level * 2 - 1);
      space.face(quad, space.lit(mix(body, c.theme.red, warm(px, pz)), -rx / size, 1 / size, -rz / size), {
        hit: { row: Math.round((i + 0.5) / stepX), series: lone ? 0 : Math.round((j + 0.5) / stepZ) },
      });
    }
  }
  const picked = scale.of(series[c.sel.series].values[c.sel.row]);
  const pin = [X(c.sel.row), BASE + (zero + (picked - zero) * ease(c.intro)) * TALL, Z(c.sel.series)];
  callout(space, c, ...pin, 18);
  space.draw(scene);
};

const ribbons = (scene, c) => {
  const { labels, series } = c.data;
  const rows = labels.length;
  const deep = series.length;
  const step = clamp(Math.round((c.mini ? 24 : 84) / Math.max(1, rows - 1)), 1, 24);
  const wide = (rows - 1) * step + 1;
  const gap = Math.min(0.42, 1.6 / deep);
  const hx = 1.3;
  const hz = (deep * gap) / 2 + 0.04;
  const X = (r) => (r / (rows - 1)) * hx * 2 - hx;
  const Z = (s) => (s - (deep - 1) / 2) * gap;
  const scale = bounds(c);
  const zero = BASE + scale.of(0) * TALL;
  const space = new Space(c);
  room(space, c, scale, hx, hz, X, Z);
  const half = gap * 0.27;
  series.forEach((s, z) => {
    const smooth = c.engine.surface(Float64Array.from(s.values), rows, 1, step, 1);
    const color = mix(c.theme.tones[z], c.theme.red, c.warmth(z));
    const front = Z(z) + space.nearZ * half;
    const back = Z(z) - space.nearZ * half;
    const line = Array.from(smooth, (v, i) => {
      const g = grow(c, (i / wide) * 0.7 + (z / deep) * 0.3);
      const px = (i / (wide - 1)) * hx * 2 - hx;
      const y = zero + (scale.of(v) - scale.of(0)) * TALL * g;
      return { px, y, a: space.at(px, y, front), b: space.at(px, y, back), low: space.at(px, zero, front) };
    });
    for (let i = 0; i < wide - 1; i += 1) {
      const p = line[i];
      const q = line[i + 1];
      const key = space.at((p.px + q.px) / 2, 0, Z(z));
      const hit = { row: Math.round((i + 0.5) / step), series: z };
      const slope = (q.y - p.y) / (q.px - p.px);
      const size = Math.hypot(slope, 1);
      const under = p.y < zero;
      const wall = space.lit(shade(color, -0.12), 0, 0.1, space.nearZ);
      const lid = space.lit(shade(color, 0.12), -slope / size, 1 / size, 0);
      if (under) space.face([p.a, q.a, q.b, p.b], lid, { key, hit });
      space.face([p.low, q.low, q.a, p.a], wall, { key, hit });
      if (!under) space.face([p.a, q.a, q.b, p.b], lid, { key, hit });
    }
    const tip = space.nearX > 0 ? line.at(-1) : line[0];
    space.face([tip.low, tip.a, tip.b, space.at(tip.px, zero, back)], space.lit(shade(color, -0.12), space.nearX, 0.1, 0), {
      key: space.at(tip.px, 0, Z(z)), hit: { row: space.nearX > 0 ? rows - 1 : 0, series: z },
    });
    if (z === c.sel.series) {
      const spot = line[c.sel.row * step];
      const seat = space.at(spot.px, spot.y + 0.035, Z(z));
      if (!c.mini) space.ball(seat, 0.045, c.theme.red, { key: space.at(spot.px, 0, front), hit: { row: c.sel.row, series: z } });
      callout(space, c, spot.px, spot.y, Z(z), 22);
    }
  });
  space.draw(scene);
};

const helix = (scene, c) => {
  const { labels } = c.data;
  const { values } = c.data.series[c.sel.series];
  const n = values.length;
  const max = Math.max(...values, 1e-9);
  const space = new Space({ ...c, camera: { yaw: c.camera.yaw, pitch: c.camera.pitch * 0.72 } });
  const reach = 1.22;
  const height = 1.5;
  const turns = Math.max(1, Math.min(3, n / 11));
  const circle = (y, r) => Array.from({ length: 65 }, (_, i) => space.at(Math.cos((i / 64) * TAU) * r, y, Math.sin((i / 64) * TAU) * r));
  if (!c.mini) {
    for (const k of [0.5, 1]) {
      space.rail(circle(-height / 2 - 0.08, reach * k), { open: true, stroke: css(c.theme.line), width: 1.2 });
      const side = space.at(space.cos * reach * k, -height / 2 - 0.08, space.sin * reach * k);
      space.tag(side, formatNumber(max * k), { dx: 6, dy: 14, size: 12, fill: css(c.theme.soft) });
    }
  }
  const bead = clamp(1.1 / n, 0.035, 0.1);
  const spine = Array.from({ length: 13 }, (_, i) => space.at(0, -height / 2 + (i / 12) * height, 0));
  for (let i = 0; i < 12; i += 1) space.face([spine[i], spine[i + 1]], css(c.theme.soft), { open: true, width: c.mini ? 1 : 2.5 });
  values.forEach((v, r) => {
    const g = grow(c, r / n);
    const angle = (r / n) * TAU * turns + (1 - g) * 1.4 - 0.5;
    const y = n === 1 ? 0 : -height / 2 + (r / (n - 1)) * height;
    const length = (v / max) * reach * g;
    const heat = c.heat(r, c.sel.series);
    const color = mix(mix(c.theme.tones[1], c.theme.tones[0], r / n), c.theme.red, heat);
    const hit = { row: r, series: c.sel.series };
    const joints = Array.from({ length: 5 }, (_, i) => space.at(Math.cos(angle) * length * (i / 4), y, Math.sin(angle) * length * (i / 4)));
    const width = (bead * space.focal) / 6;
    for (let i = 0; i < 4; i += 1) space.face([joints[i], joints[i + 1]], css(shade(color, -0.06 + i * 0.05)), { open: true, width: width * 0.62, hit });
    space.ball(joints[4], bead * (1 + heat * 0.35), color, { hit });
    if (c.mini) return;
    const chosen = r === c.sel.row;
    if (chosen || n <= 16) {
      space.tag(joints[4], chosen ? `${short(labels[r], 14)} ${formatNumber(v)}` : short(labels[r], 14), {
        dy: -bead * space.focal * 0.19 - 8, align: "middle", size: chosen ? 19 : 12, weight: chosen ? 800 : 600, font: chosen ? "display" : "body",
        fill: css(chosen ? c.theme.red : c.theme.ink), halo: css(c.theme.ground), alpha: g,
      });
    }
  });
  space.draw(scene);
};

const positive = (data) => (data.series.some((s) => s.values.some((v) => v < 0)) ? "Needs values of 0 or more" : "");
const filled = (data) => positive(data) || (data.series.every((s) => s.values.some((v) => v > 0)) ? "" : "Needs a value above 0");
const plural = (data) => (data.labels.length < 2 ? "Needs at least 2 rows" : "");

export const CHARTS = [
  { id: "towers", name: "Towers", deep: true, draw: towers, blocked: () => "" },
  { id: "vials", name: "Vials", solo: true, draw: vials, blocked: positive },
  { id: "terrain", name: "Terrain", deep: true, draw: terrain, blocked: plural },
  { id: "cells", name: "Cells", solo: true, draw: cells, blocked: filled },
  { id: "ribbons", name: "Ribbons", deep: true, draw: ribbons, blocked: plural },
  { id: "pulse", name: "Pulse", draw: pulse, blocked: () => "" },
  { id: "helix", name: "Helix", deep: true, solo: true, draw: helix, blocked: positive },
  {
    id: "rings", name: "Rings", solo: true, draw: rings,
    blocked: (data) => positive(data) || (data.labels.length > 24 ? "Fits up to 24 rows" : ""),
  },
];

