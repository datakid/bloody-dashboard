export const FONTS = {
  display: "Anybody, 'Arial Black', sans-serif",
  body: "'Hanken Grotesk', 'Helvetica Neue', Arial, sans-serif",
};

export const THEMES = {
  day: {
    ground: [228, 232, 237],
    ink: [31, 18, 24],
    soft: [88, 80, 90],
    line: [196, 202, 211],
    glass: [255, 255, 255],
    pale: [184, 194, 206],
    red: [212, 17, 46],
    tones: [
      [78, 36, 52],
      [92, 116, 140],
      [214, 160, 62],
      [140, 98, 112],
      [58, 78, 98],
      [168, 178, 190],
      [150, 110, 58],
      [110, 140, 140],
    ],
  },
  night: {
    ground: [24, 21, 26],
    ink: [241, 236, 238],
    soft: [172, 163, 171],
    line: [60, 54, 63],
    glass: [92, 84, 96],
    pale: [66, 66, 80],
    red: [236, 44, 68],
    tones: [
      [146, 104, 122],
      [116, 142, 168],
      [222, 176, 92],
      [188, 150, 160],
      [84, 104, 128],
      [196, 202, 212],
      [170, 132, 82],
      [130, 164, 162],
    ],
  },
};

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const css = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
export const shade = (c, k) => (k < 0 ? mix(c, [14, 6, 12], -k) : mix(c, [255, 250, 248], k));

const n = (v) => Math.round(v * 100) / 100;

export class Scene {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.ops = [];
  }
  poly(points, style) {
    this.ops.push({ kind: "poly", points, ...style });
  }
  path(d, style) {
    this.ops.push({ kind: "path", d, ...style });
  }
  disc(x, y, r, style) {
    this.ops.push({ kind: "disc", x, y, r: Math.max(r, 0), ...style });
  }
  text(x, y, value, style) {
    this.ops.push({ kind: "text", x, y, value: String(value), size: 13, weight: 500, font: "body", align: "start", ...style });
  }
  line(x1, y1, x2, y2, style) {
    this.poly([x1, y1, x2, y2], { open: true, ...style });
  }
}

const trace = (g, op) => {
  g.beginPath();
  if (op.kind === "disc") {
    g.arc(op.x, op.y, op.r, 0, Math.PI * 2);
    return undefined;
  }
  if (op.kind === "path") {
    op.path2d ??= new Path2D(op.d);
    return op.path2d;
  }
  const p = op.points;
  g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  if (!op.open) g.closePath();
  return undefined;
};

const canvasFill = (g, fill) => {
  if (typeof fill === "string") return fill;
  const made = fill.radial
    ? g.createRadialGradient(fill.fx, fill.fy, 0, fill.x, fill.y, Math.max(fill.r, 0.01))
    : g.createLinearGradient(fill.x1, fill.y1, fill.x2, fill.y2);
  for (const [at, color, alpha = 1] of fill.stops) {
    made.addColorStop(at, `rgba(${color.map(Math.round).join(",")},${alpha})`);
  }
  return made;
};

export const paintCanvas = (g, scene, ratio, ground) => {
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, scene.width, scene.height);
  if (ground) {
    g.fillStyle = css(ground);
    g.fillRect(0, 0, scene.width, scene.height);
  }
  g.lineJoin = "round";
  g.lineCap = "round";
  for (const op of scene.ops) {
    g.globalAlpha = op.alpha ?? 1;
    if (op.kind === "text") {
      g.font = `${op.weight} ${op.size}px ${FONTS[op.font]}`;
      g.textAlign = op.align === "middle" ? "center" : op.align;
      if (op.halo) {
        g.strokeStyle = op.halo;
        g.lineWidth = 4;
        g.strokeText(op.value, op.x, op.y);
      }
      g.fillStyle = op.fill;
      g.fillText(op.value, op.x, op.y);
      continue;
    }
    const path = trace(g, op);
    if (op.fill) {
      g.fillStyle = canvasFill(g, op.fill);
      if (path) g.fill(path);
      else g.fill();
    }
    if (op.stroke) {
      g.strokeStyle = op.stroke;
      g.lineWidth = op.width ?? 1;
      if (path) g.stroke(path);
      else g.stroke();
    }
  }
  g.globalAlpha = 1;
};

export const findHit = (g, scene, x, y) => {
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = scene.ops.length - 1; i >= 0; i -= 1) {
    const op = scene.ops[i];
    if (!op.hit) continue;
    const path = trace(g, op);
    if (path ? g.isPointInPath(path, x, y) : g.isPointInPath(x, y)) return op.hit;
  }
  return null;
};

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export const toSvg = (scene, ground, title) => {
  const defs = [];
  const fillOf = (fill) => {
    if (!fill) return "none";
    if (typeof fill === "string") return fill;
    const id = `g${defs.length}`;
    const stops = fill.stops
      .map(([at, color, alpha = 1]) => `<stop offset="${n(at)}" stop-color="${css(color)}" stop-opacity="${n(alpha)}"/>`)
      .join("");
    defs.push(
      fill.radial
        ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(fill.x)}" cy="${n(fill.y)}" r="${n(fill.r)}" fx="${n(fill.fx)}" fy="${n(fill.fy)}">${stops}</radialGradient>`
        : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(fill.x1)}" y1="${n(fill.y1)}" x2="${n(fill.x2)}" y2="${n(fill.y2)}">${stops}</linearGradient>`,
    );
    return `url(#${id})`;
  };
  const body = scene.ops.map((op) => {
    const alpha = op.alpha === undefined ? "" : ` opacity="${n(op.alpha)}"`;
    if (op.kind === "text") {
      const halo = op.halo ? ` stroke="${op.halo}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : "";
      return `<text x="${n(op.x)}" y="${n(op.y)}" font-family="${escape(FONTS[op.font])}" font-size="${n(op.size)}" font-weight="${op.weight}" text-anchor="${op.align}" fill="${op.fill}"${halo}${alpha}>${escape(op.value)}</text>`;
    }
    const look = `fill="${fillOf(op.fill)}"${op.stroke ? ` stroke="${op.stroke}" stroke-width="${n(op.width ?? 1)}"` : ""}${alpha}`;
    if (op.kind === "disc") return `<circle cx="${n(op.x)}" cy="${n(op.y)}" r="${n(op.r)}" ${look}/>`;
    if (op.kind === "path") return `<path d="${op.d}" ${look}/>`;
    return `<${op.open ? "polyline" : "polygon"} points="${op.points.map(n).join(" ")}" ${look}/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${scene.width} ${scene.height}" width="${scene.width}" height="${scene.height}" stroke-linejoin="round" stroke-linecap="round"><title>${escape(title)}</title><defs>${defs.join("")}</defs><rect width="100%" height="100%" fill="${css(ground)}"/>${body.join("")}</svg>`;
};

