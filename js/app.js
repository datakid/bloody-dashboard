// Blood lays out and moves the cells, Ink paints them, this file directs the scene.
(async () => {
  const $ = (id) => document.getElementById(id);
  const SLIM = innerWidth < 620, CALM = matchMedia("(prefers-reduced-motion: reduce)").matches || new URLSearchParams(location.search).has("still");
  const W = SLIM ? 900 : 1600, H = SLIM ? 1000 : 900;           // picture
  const BW = SLIM ? 720 : 1024, BH = SLIM ? 800 : 576;          // Blood's buffer, same proportions
  const FW = BW / 2, FH = BH / 2, N = SLIM ? 90000 : 200000, MAX = Data.MAX, TAU = Math.PI * 2;
  const S = Math.min(W / 2.1, H / 1.6), X = (x) => W / 2 + x * S, Y = (y) => H * 0.56 - y * S;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), fract = (v) => v - Math.floor(v);

  const KINDS = ["Columns", "Ring", "Bubbles", "Waterfall", "Out of 100"];
  const ICONS = ["M3 11h4v10H3zM10 4h4v17h-4zM17 8h4v13h-4z",
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8z",
    "M8 5a6 6 0 1 0 0 12A6 6 0 0 0 8 5zm10 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm-1-8a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
    "M2 3h5v8H2zM9.500 9h5v6h-5zM17 14h5v7h-5z",
    "M3 3h5v5H3zM9.500 3h5v5h-5zM16 3h5v5h-5zM3 9.500h5v5H3zM9.500 9.500h5v5h-5zM16 9.500h5v5h-5zM3 16h5v5H3zM9.500 16h5v5h-5z"];
  const SHOUT = ["ドン!", "ぐるん!", "ぽよん!", "ザーッ!", "わらわら"];
  const LOOKS = [
    { name: "Cells", id: "cells", mode: 1, tempo: 0.5, ink: "#254240", paper: "#eaf1ea", eye: "#254240",
      tones: ["#df6678", "#efa077", "#e6c368", "#69b79b", "#6b9fd2", "#9c87cc", "#d587b4", "#8fa1a1"] },
    { name: "Manga", id: "manga", mode: 1, tempo: 1, ink: "#2a2430", paper: "#f6f0e3", eye: "#2a2430",
      tones: ["#d0423e", "#453d4e", "#b9ada5", "#ded3c1", "#7b707c", "#dd9386", "#978c92", "#ece3d2"] },
    { name: "Liquid", id: "liquid", mode: 2, tempo: 0.7, ink: "#f0e9f2", paper: "#282439", eye: "#2b1d35",
      tones: ["#ee566d", "#fb9a5e", "#f7cd78", "#53c4ae", "#689fee", "#a486ea", "#e781b8", "#9aaec1"] },
  ];

  // ---------------------------------------------------------------- state
  let kind = 0, style = 1, look = LOOKS[1], sorted = false, col = 0;
  let heads = [], rows = [], unsure = false, items = [], total = 0, top = 0, low = 0, ranks = [], tones = [];
  let pinned = 99, hover = 99, focus = 99, dim = 0, shapes = [], cam = {}, actors = [];
  let born = -1e9, landed = true, landedAt = -1e9, until = 0, running = false, last = 0, ms = 0, said = 0;
  const mouse = { x: W / 2, y: H / 2, px: 0, py: 0, in: false };

  // ---------------------------------------------------------------- Blood
  const wasm = Uint8Array.from(atob(window.BLOOD_WASM), (c) => c.charCodeAt(0));
  const x = (await WebAssembly.instantiate(wasm, {})).instance.exports;
  x.__wasm_call_ctors?.();
  const alloc = (T, n) => {
    const at = x.blood_alloc(n * T.BYTES_PER_ELEMENT, 16) >>> 0;
    if (!at) throw Error("out of memory");
    return { T, at, n };
  };
  const view = (s) => new s.T(x.memory.buffer, s.at, s.n);
  const mem = {
    share: alloc(Float64Array, MAX), target: alloc(Float64Array, N * 3), owner: alloc(Uint32Array, N),
    anchor: alloc(Float64Array, MAX * 3), pos: alloc(Float64Array, N * 3), pix: alloc(Uint32Array, BW * BH),
    colors: alloc(Uint32Array, MAX), marks: alloc(Float64Array, MAX * 2), back: alloc(Uint32Array, BW * BH),
    field: alloc(Uint32Array, BW * BH / 4), who: alloc(Uint32Array, BW * BH / 4),
  };
  const abgr = (hex) => { const v = parseInt(hex.slice(1), 16); return (0xff000000 | ((v & 255) << 16) | (v & 65280) | (v >> 16)) >>> 0; };
  { // Everything starts as one drop of ink in the middle of the page.
    const p = view(mem.pos);
    for (let i = 0; i < N; i++) {
      const r = Math.sqrt(Math.random()) * 0.16, a = Math.random() * TAU;
      p[i * 3] = Math.cos(a) * r; p[i * 3 + 1] = Math.sin(a) * r; p[i * 3 + 2] = 0;
    }
  }
  const canvas = $("c"); canvas.width = W; canvas.height = H; canvas.style.aspectRatio = W + "/" + H;
  const g = canvas.getContext("2d");
  const ink = Ink(FW, FH, W, H);
  const plain = ink ? null : Object.assign(document.createElement("canvas"), { width: BW, height: BH });

  // ---------------------------------------------------------------- layout
  // Blood places the cells in its own square-ish space; here they are fitted to the page.
  const layout = () => {
    const n = items.length, shares = items.map((i) => i.value / total), t = view(mem.target);
    const units = Data.hundred(shares), blood = kind === 4 ? units.map((u) => u / 100) : shares;
    mem.share.n = n; view(mem.share).set(blood);
    x.sw_layout(kind, mem.share.at, n, mem.target.at, N * 3, mem.owner.at, N, mem.anchor.at, MAX * 3);
    const sx = (W / 2 / S - 0.17) / 0.9, pitch = 1.8 / n, big = Math.max(...shares);
    const base = -0.3 * H / S, tall = 0.56 * H / S, own = view(mem.owner);
    cam = { sx, base, tall, floor: 1e5, big };
    if (kind === 0 || kind === 3) {
      cam.floor = Y(base);
      const span = kind === 0 ? 1 : 1.05, wide = pitch * sx * (kind === 0 ? 0.62 : 0.74);
      let before = 0;
      shapes = shares.map((s, k) => {
        const mid = (-0.9 + pitch * (k + 0.5)) * sx, h = tall * (kind === 0 ? s / big : s);
        const foot = kind === 0 ? base : base + tall * (1 - before - s); before += s;
        const size = Math.min(wide, h);
        return { x: mid, y: foot + h - size * 0.5, size, w: wide, top: foot + h, foot, r: 0 };
      });
      for (let i = 0; i < N; i++) {
        const j = i * 3; t[j] *= sx;
        let u = (t[j + 1] + 0.5) / span;
        // Columns reach below the floor line so the wobble never lifts them off it.
        if (kind === 0) { const h = shares[own[i]] / big; u = -0.05 + (u / h) * (h + 0.05); }
        t[j + 1] = base + u * tall;
      }
    } else if (kind === 1) {
      const rs = Math.min(0.3 * H, 0.27 * W) / S / 0.52; cam.ring = rs;
      let before = 0;
      shapes = shares.map((s) => {
        const a = (before + s / 2) * TAU, r = 0.42 * rs; before += s;
        return { x: Math.sin(a) * r, y: Math.cos(a) * r, a, size: Math.min(0.17 * rs, s * TAU * r * 0.8) };
      });
      for (let i = 0; i < N; i++) { t[i * 3] *= rs; t[i * 3 + 1] *= rs; }
    } else if (kind === 2) {
      const roots = shares.map(Math.sqrt), sum = roots.reduce((a, b) => a + b, 0);
      const radii = roots.map((r) => Math.min(0.52, 0.93 * r / sum)), full = radii.reduce((a, r) => a + r * 2 + 0.004, 0);
      const b = Math.min(1.84 * sx / full, 0.27 * H / S / Math.max(...radii)), shift = 0.95 - full / 2;
      let left = -0.95;
      shapes = radii.map((r) => { const cx = (left + r + shift) * b; left += r * 2 + 0.004; return { x: cx, y: 0, size: r * b * 1.38, r: r * b * 0.92 }; });
      for (let i = 0; i < N; i++) { // 0.92 on every bubble leaves a gap and keeps their proportions
        const c = shapes[own[i]].x; t[i * 3] = c + ((t[i * 3] + shift) * b - c) * 0.92; t[i * 3 + 1] *= b * 0.92;
      }
    } else {
      const cols = SLIM ? 10 : 20, lines = 100 / cols, step = Math.min(W * 0.88 / cols, H * 0.5 / lines) / S;
      cam.seats = Array.from({ length: 100 }, (_, c) => {
        const cx = SLIM ? c % 10 : Math.floor(c / lines), cy = SLIM ? Math.floor(c / 10) : c % lines;
        return { x: (cx - cols / 2 + 0.5) * step, y: (lines / 2 - cy - 0.5) * step + 0.06 };
      });
      cam.step = step; cam.units = units;
      const sums = items.map(() => [0, 0, 0]);
      let k = 0, used = 0;
      cam.seats.forEach((s, c) => { while (c >= used + units[k]) used += units[k++]; s.k = k; sums[k][0] += s.x; sums[k][1] += s.y; sums[k][2]++; });
      shapes = sums.map(([a, b, m]) => ({ x: a / (m || 1), y: b / (m || 1), size: 0 }));
      for (let i = 0; i < N; i++) {
        const s = cam.seats[Math.min(99, Math.floor((i + 0.5) / N * 100))];
        const r = Math.sqrt(fract(i * 0.7548776662466927)) * step * 0.29, a = fract(i * 0.5698402909980532) * TAU;
        t[i * 3] = s.x + Math.cos(a) * r; t[i * 3 + 1] = s.y + Math.sin(a) * r;
      }
    }
    // Where each group's middle should end up, so faces can ride along with the moving cells.
    actors = items.map((_, k) => ({ ...(actors[k] || { shown: 0, ox: 0, oy: 0, vy: 0 }), hx: 0, hy: 0, n: 0 }));
    for (let i = 0; i < N; i += 61) { const a = actors[own[i]]; a.hx += t[i * 3]; a.hy += t[i * 3 + 1]; a.n++; }
    actors.forEach((a) => { if (a.n) { a.hx /= a.n; a.hy /= a.n; } });
  };

  // The jump before the landing. Liquid is lifted instead and falls back.
  const leap = (pour) => {
    const p = view(mem.pos), t = view(mem.target);
    if (CALM) {                                                        // no motion wanted: start at the finished chart
      for (let j = 0; j < N * 3; j += 3) { p[j] = t[j]; p[j + 1] = t[j + 1]; p[j + 2] = 0; }
      actors.forEach((a, k) => { a.shown = items[k].value; }); return;
    }
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (look.mode === 2) {
        if (pour) { p[j] = t[j]; p[j + 1] = 1 + Math.random() * 1.3; p[j + 2] = 0; }
        else p[j + 1] += Math.random() ** 2 * 0.45;
      } else p[j + 2] += 0.012 + Math.random() * 0.03;
    }
  };
  const hop = (k) => {
    if (CALM) return;
    const p = view(mem.pos), o = view(mem.owner), s = shapes[k], lift = clamp((s?.size || 0.15) * 0.16, 0.015, 0.05);
    for (let i = 0; i < N; i++) if (o[i] === k) {
      const j = i * 3;
      if (look.mode === 2) p[j + 1] += Math.random() ** 3 * 0.34; else p[j + 2] += lift * (0.75 + Math.random() * 0.5);
    }
  };
  // Drag the pointer through the chart and the cells are pushed along, then flow back.
  const stir = (ux, uy, dx, dy) => {
    if (CALM) return;
    const p = view(mem.pos), R = 0.13, far = R * R; dx = clamp(dx, -0.1, 0.1); dy = clamp(dy, -0.1, 0.1);
    for (let j = 0; j < N * 3; j += 3) {
      const ex = p[j] - ux, ey = p[j + 1] - uy, d = ex * ex + ey * ey;
      if (d < far) { const w = (1 - d / far) * 0.62; p[j] += dx * w; p[j + 1] += dy * w; }
    }
  };

  // ---------------------------------------------------------------- drawing helpers
  const BIG = '"Dela Gothic One","Arial Black",sans-serif', TEXT = '"Zen Kaku Gothic New",system-ui,sans-serif';
  const sheet = (run) => {
    const c = Object.assign(document.createElement("canvas"), { width: W, height: H }); run(c.getContext("2d")); return c;
  };
  const short = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  const full = (v, like) => v.toLocaleString("en", { maximumFractionDigits: Number.isInteger(like) ? 0 : 2 });
  const font = (c, size, face, weight = "") => { c.font = `${weight} ${Math.round(size)}px ${face}`; };
  const fit = (c, text, width, size, face, weight, least = 17) => {
    font(c, size, face, weight);
    const w = c.measureText(text).width;
    if (w > width) { size = Math.max(least, size * width / w); font(c, size, face, weight); }
    while (text.length > 2 && c.measureText(text).width > width) text = text.replace(/.…?$/, "") .trimEnd() + "…";
    return text;
  };
  const write = (c, text, px, py, color, halo = 9) => {
    c.lineJoin = "round"; c.lineWidth = halo; c.strokeStyle = look.paper; c.strokeText(text, px, py);
    c.fillStyle = color; c.fillText(text, px, py);
  };
  const share = (k) => { const p = items[k].value / total * 100; return (p < 1 ? p.toFixed(1) : Math.round(p)) + "%"; };

  // ---------------------------------------------------------------- the page behind the chart
  let decor, plate;
  const paintDecor = (c) => {
    c.fillStyle = look.paper; c.fillRect(0, 0, W, H);
    const rnd = (i) => fract(Math.sin(i * 127.1) * 43758.5);
    if (look.id === "manga") {
      const s = shapes[top] || { x: 0, y: 0 }, cx = X(s.x), cy = Y(s.y);
      c.fillStyle = look.ink; c.globalAlpha = 0.1;                     // focus lines towards the winner
      for (let i = 0; i < 120; i++) {
        const a = i / 120 * TAU + rnd(i) * 0.04, r = H * (0.5 + rnd(i + 9) * 0.28), w = 0.0025 + rnd(i + 4) * 0.007;
        c.beginPath(); c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        c.lineTo(cx + Math.cos(a - w) * W * 1.3, cy + Math.sin(a - w) * W * 1.3);
        c.lineTo(cx + Math.cos(a + w) * W * 1.3, cy + Math.sin(a + w) * W * 1.3); c.fill();
      }
      c.globalAlpha = 0.16;                                            // screentone fading up from the corner
      for (let y = 0, row = 0; y < H + 14; y += 7, row++) for (let q = row % 2 ? 7 : 0; q < W + 14; q += 14) {
        const r = 6.2 * (1 - Math.hypot((W - q) / W, (H - y) / H * 0.8) * 1.55);
        if (r > 0.7) { c.beginPath(); c.arc(q, y, r, 0, TAU); c.fill(); }
      }
      c.globalAlpha = 1;
    } else if (look.id === "liquid") {
      const sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#322c48"); sky.addColorStop(1, "#221e31");
      c.fillStyle = sky; c.fillRect(0, 0, W, H);
      ["#3a3353", "#352f4d", "#2f2a45"].forEach((color, i) => {        // slow hills of liquid
        c.fillStyle = color; c.beginPath(); c.moveTo(-60, H + 60);
        for (let q = -60; q <= W + 60; q += 20) c.lineTo(q, H * (0.5 + i * 0.16) + Math.sin(q / (210 - i * 30) + i * 2) * 42);
        c.lineTo(W + 60, H + 60); c.fill();
      });
    } else {
      c.strokeStyle = "#cfded3"; c.lineWidth = 3;                      // a dish under the lens
      [0.62, 0.66, 0.9].forEach((r) => { c.beginPath(); c.arc(W / 2, H * 0.56, H * r, 0, TAU); c.stroke(); });
      for (let i = 0; i < 34; i++) {
        const r = 14 + rnd(i) * 44, px = rnd(i + 50) * W, py = rnd(i + 90) * H;
        c.fillStyle = i % 3 ? "#dfeae1" : "#f0dfdc"; c.beginPath(); c.ellipse(px, py, r, r * 0.86, rnd(i) * 3, 0, TAU); c.fill();
        c.fillStyle = i % 3 ? "#cfded3" : "#e6cdca"; c.beginPath(); c.arc(px + r * 0.15, py, r * 0.3, 0, TAU); c.fill();
      }
    }
  };
  const paintPlate = (c) => {
    const left = X(-0.9 * cam.sx), right = X(0.9 * cam.sx);
    c.textBaseline = "alphabetic";
    if (kind === 0 || kind === 3) {
      const max = kind === 0 ? Math.max(...items.map((i) => i.value)) : 100;
      c.strokeStyle = look.ink; c.lineWidth = 2; c.textAlign = "right"; font(c, SLIM ? 21 : 20, TEXT, 700);
      for (const v of Data.ticks(max)) {
        const y = Y(cam.base + cam.tall * v / max);
        c.globalAlpha = 0.17; c.beginPath(); c.moveTo(left, y); c.lineTo(right, y); if (v) c.stroke();
        c.globalAlpha = 1; write(c, short.format(v) + (kind === 3 ? "%" : ""), left - 12, y + 7, look.ink, 6);
      }
      if (kind === 3) {
        c.setLineDash([4, 9]); c.lineWidth = 3; c.globalAlpha = 0.5;
        shapes.forEach((s, k) => {
          const n = shapes[k + 1]; if (!n) return;
          c.beginPath(); c.moveTo(X(s.x), Y(s.foot)); c.lineTo(X(n.x), Y(s.foot)); c.stroke();
        });
        c.setLineDash([]); c.globalAlpha = 1;
      }
    }
    // Title, top left
    const room = SLIM ? 470 : 900; c.textAlign = "left";
    const title = fit(c, $("title").value || "Untitled", room, SLIM ? 38 : 44, BIG, "", 24), tw = c.measureText(title).width;
    if (look.id === "manga") {
      font(c, 22, TEXT, 700); const wide = Math.max(tw, c.measureText(caption()).width) + 48;
      c.fillStyle = look.ink; c.beginPath(); c.moveTo(51, 47); c.lineTo(51 + wide, 41); c.lineTo(51 + wide, 147); c.lineTo(51, 147); c.fill();
      c.fillStyle = "#fffaf0"; c.strokeStyle = look.ink; c.lineWidth = 4;
      c.beginPath(); c.moveTo(42, 40); c.lineTo(42 + wide, 34); c.lineTo(42 + wide, 138); c.lineTo(42, 138); c.closePath(); c.fill(); c.stroke();
    }
    fit(c, $("title").value || "Untitled", room, SLIM ? 38 : 44, BIG, "", 24);
    c.fillStyle = look.ink; c.fillText(title, 64, 89);
    font(c, 22, TEXT, 700); c.fillText(caption(), 65, 122);
    if (look.id === "manga") { c.strokeStyle = look.ink; c.lineWidth = 7; c.strokeRect(17, 17, W - 34, H - 34); }
  };
  const caption = () => (heads[col] ? heads[col] + ", total " : "Total ") + total.toLocaleString("en", { maximumFractionDigits: 2 });
  const repaint = () => { if (!items.length) return; decor = sheet(paintDecor); plate = sheet(paintPlate); };

  // ---------------------------------------------------------------- characters
  const face = (k, px, py, size, t, a, moving) => {
    const u = size / 10, manga = look.id === "manga", happy = focus === k, first = k === top && items.length > 1, last_ = k === low && items.length > 2;
    if (size < 15) return;
    const dx = mouse.in ? mouse.x - px : Math.sin(t / 1900 + k) * 200, dy = mouse.in ? mouse.y - py : 20, d = Math.hypot(dx, dy) || 1;
    const lx = dx / d * Math.min(1, d / 160), ly = dy / d * Math.min(1, d / 160), shut = !CALM && (t + k * 1170) % 4300 < 120;
    g.save(); g.translate(px, py);
    const pull = clamp(a.vy * 9, -0.2, 0.2); g.scale(1 - Math.abs(pull) * 0.5, 1 + Math.abs(pull));
    g.lineCap = g.lineJoin = "round"; g.strokeStyle = look.eye; g.lineWidth = Math.max(2, u * 0.4);
    for (const s of [-1, 1]) {
      const ex = s * u * 1.9;
      if (manga) {
        if (happy || shut) {
          g.strokeStyle = "#fffaf0"; g.lineWidth = Math.max(5, u * 1.0); g.beginPath(); g.arc(ex, u * 0.3, u * 0.95, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
          g.strokeStyle = look.eye; g.lineWidth = Math.max(2, u * 0.45); g.stroke(); continue;
        }
        g.fillStyle = "#fffaf0"; g.beginPath(); g.ellipse(ex, 0, u * 1.25, u * (moving ? 1.75 : 1.5), 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = look.eye; g.beginPath(); g.ellipse(ex + lx * u * 0.5, ly * u * 0.55, u * (moving ? 0.38 : 0.62), u * (moving ? 0.45 : 0.85), 0, 0, TAU); g.fill();
        g.fillStyle = "#fffaf0"; g.beginPath(); g.arc(ex + lx * u * 0.5 - u * 0.2, ly * u * 0.55 - u * 0.32, u * 0.24, 0, TAU); g.fill();
        if (first) { g.lineWidth = Math.max(3, u * 0.75); g.beginPath(); g.moveTo(ex + s * u * 1.5, -u * 2.5); g.lineTo(ex - s * u * 1.1, -u * 1.55); g.stroke(); }
        else if (last_) { g.lineWidth = Math.max(2, u * 0.45); g.beginPath(); g.moveTo(ex + s * u * 1.2, -u * 1.9); g.lineTo(ex - s * u * 0.8, -u * 2.5); g.stroke(); }
        g.lineWidth = Math.max(2, u * 0.4);
      } else {
        g.fillStyle = look.eye;
        if (happy || shut) { g.beginPath(); g.arc(ex, u * 0.3, u * 0.8, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); continue; }
        g.beginPath(); g.ellipse(ex + lx * u * 0.35, ly * u * 0.35, u * 0.72, u * (moving ? 1.25 : 1.02), 0, 0, TAU); g.fill();
        g.fillStyle = "#fff"; g.beginPath(); g.arc(ex + lx * u * 0.35 - u * 0.22, ly * u * 0.35 - u * 0.38, u * 0.27, 0, TAU); g.fill();
        g.fillStyle = "#ffffff55"; g.beginPath(); g.ellipse(ex + s * u * 1.15, u * 1.5, u * 0.75, u * 0.42, 0, 0, TAU); g.fill();
      }
    }
    g.fillStyle = look.eye; g.beginPath();
    const light = manga && k !== undefined && ranks[k] === 1;          // the near-black one needs a pale mouth
    if (light) { g.fillStyle = "#fffaf0"; g.strokeStyle = "#fffaf0"; }
    if (moving) { g.ellipse(0, u * 2.6, u * 0.6, u * 0.85, 0, 0, TAU); g.fill(); }
    else if (first || happy) {
      g.moveTo(-u * 1.5, u * 1.85); g.quadraticCurveTo(0, u * 2.3, u * 1.5, u * 1.85); g.quadraticCurveTo(u * 1.1, u * 3.9, 0, u * 3.9); g.quadraticCurveTo(-u * 1.1, u * 3.9, -u * 1.5, u * 1.85); g.fill();
      g.fillStyle = light ? "#d0423e" : "#f59a93"; g.beginPath(); g.ellipse(0, u * 3.35, u * 0.65, u * 0.38, 0, 0, TAU); g.fill();
    } else if (last_) {
      g.moveTo(-u * 0.9, u * 2.9); g.quadraticCurveTo(-u * 0.45, u * 2.2, 0, u * 2.7); g.quadraticCurveTo(u * 0.45, u * 3.2, u * 0.9, u * 2.5); g.stroke();
      const fall = CALM ? 0.3 : (t / 1500) % 1;
      g.globalAlpha = 1 - fall; g.fillStyle = "#a9d8ea"; g.strokeStyle = look.eye; g.lineWidth = Math.max(1.5, u * 0.25);
      g.translate(u * 4, -u * 1.6 + fall * u * 2.4); g.beginPath(); g.moveTo(0, -u * 1.1); g.quadraticCurveTo(u * 1.1, u * 0.7, 0, u * 0.7); g.quadraticCurveTo(-u * 1.1, u * 0.7, 0, -u * 1.1); g.fill(); g.stroke();
    } else { g.arc(0, u * 1.7, u * 0.95, 0.3, Math.PI - 0.3); g.stroke(); }
    g.restore();
  };
  // Rubber-hose arms for whoever is winning.
  const arms = (s, a, t) => {
    const reach = Math.min(s.w * 0.34, 1.8 / items.length * cam.sx * 0.3) * S, y = Y(s.y + a.oy) + s.size * S * 0.22;
    if (reach < 22 || s.size * S < 70) return;
    for (const d of [-1, 1]) {
      const sx = X(s.x + a.ox + d * s.w / 2) - d * 3, wave = CALM ? 0 : Math.sin(t / 260 + d) * 7 - a.vy * 900;
      const hx = sx + d * reach, hy = y - reach * 1.55 + wave;
      g.lineCap = "round"; g.beginPath(); g.moveTo(sx, y); g.quadraticCurveTo(sx + d * reach * 1.15, y + reach * 0.35, hx, hy);
      const line = look.id === "liquid" ? "#4a1c34" : look.ink;
      g.strokeStyle = line; g.lineWidth = 19; g.stroke(); g.strokeStyle = tones[top]; g.lineWidth = 9; g.stroke();
      g.fillStyle = "#fffaf0"; g.strokeStyle = line; g.lineWidth = 5;
      g.beginPath(); g.arc(hx, hy, 15, 0, TAU); g.fill(); g.stroke();
      g.beginPath(); g.arc(hx - d * 12, hy + 3, 6.5, 0, TAU); g.fill(); g.stroke();
    }
  };

  // ---------------------------------------------------------------- words on the chart
  const labels = () => {
    const ink_ = look.ink, room = 1.8 / items.length * cam.sx * S, size = SLIM ? 34 : 38;
    const alpha = (k) => { g.globalAlpha = focus < 8 && focus !== k ? 1 - dim * 0.8 : 1; };
    const number = (k, width) => {
      const v = actors[k].shown, text = full(v, items[k].value); font(g, size, BIG);
      return fit(g, g.measureText(text).width > width * 1.5 ? short.format(v) : text, width, size, BIG, "", 18);
    };
    g.textAlign = "center"; g.textBaseline = "alphabetic";
    if (kind === 0 || kind === 3) {
      shapes.forEach((s, k) => {
        alpha(k); const lift = Math.max(0, actors[k].oy) * S;
        write(g, number(k, room * 0.96), X(s.x), Y(s.top) - 22 - lift, ink_);
        write(g, fit(g, items[k].name, room * 0.92, 25, TEXT, 700), X(s.x), cam.floor + 42, ink_, 6);
      });
      g.globalAlpha = 1; g.strokeStyle = ink_; g.lineWidth = 6; g.lineCap = "round";
      g.beginPath(); g.moveTo(X(-0.9 * cam.sx), cam.floor); g.lineTo(X(0.9 * cam.sx), cam.floor); g.stroke();
    } else if (kind === 1) {
      const out = 0.52 * cam.ring * S;
      for (const side of [-1, 1]) {
        const list = shapes.map((s, k) => ({ s, k })).filter(({ s }) => (Math.sin(s.a) >= 0 ? 1 : -1) === side)
          .map(({ s, k }) => ({ s, k, y: Y(0) - Math.cos(s.a) * (out + 34) })).sort((a, b) => a.y - b.y);
        for (let i = 1; i < list.length; i++) list[i].y = Math.max(list[i].y, list[i - 1].y + 76);
        for (let i = list.length - 1, max = H - 62; i >= 0; i--, max -= 76) list[i].y = Math.min(list[i].y, max);
        for (const { s, k, y } of list) {
          alpha(k); const dy = (y - Y(0)) / (out + 34), near = Math.sqrt(Math.max(0, 1 - dy * dy)) * out;
          const ex = W / 2 + side * (Math.max(near, Math.abs(Math.sin(s.a)) * out * 0.9) + 52);
          g.strokeStyle = ink_; g.lineWidth = 3; g.lineCap = "round"; g.beginPath();
          g.moveTo(W / 2 + Math.sin(s.a) * (out + 12), Y(0) - Math.cos(s.a) * (out + 12)); g.lineTo(ex - side * 9, y); g.stroke();
          g.textAlign = side > 0 ? "left" : "right"; const width = side > 0 ? W - 34 - ex : ex - 34;
          write(g, number(k, width), ex, y + 5, ink_); write(g, fit(g, `${items[k].name}, ${share(k)}`, width, 24, TEXT, 700), ex, y + 34, ink_, 6);
        }
      }
      g.globalAlpha = 1; g.textAlign = "center"; const inner = 0.56 * cam.ring * S, who = focus < 8 ? focus : top;
      g.fillStyle = ink_; fit(g, share(who), inner, 62, BIG); g.fillText(share(who), W / 2, Y(0) + 14);
      const name = fit(g, items[who].name, inner * 0.86, 25, TEXT, 700); g.fillText(name, W / 2, Y(0) + 48);
    } else if (kind === 2) {
      let under = false;
      shapes.forEach((s, k) => {
        alpha(k); const tight = s.r * S < 82; under = tight && !under;
        const width = Math.max(s.r * 2 * S, 120) * 1.04, y = under ? Y(-s.r) + 54 : Y(s.r + Math.max(0, actors[k].oy)) - 50;
        const cx = clamp(X(s.x), 90, W - 90);
        write(g, number(k, width), cx, y, ink_); write(g, fit(g, items[k].name, width, 24, TEXT, 700), cx, y + 30, ink_, 6);
      });
    } else {
      font(g, 27, TEXT, 700); const list = items.map((it, k) => { const text = `${fitName(it.name)} ${share(k)}`; return { k, text, w: g.measureText(text).width + 66 }; });
      const lines = [[]]; let sum = 0;
      for (const l of list) { if (sum + l.w > W - 100 && sum) { lines.push([]); sum = 0; } lines.at(-1).push(l); sum += l.w; }
      let y = Y(Math.min(...cam.seats.map((s) => s.y)) - cam.step / 2) + 62; g.textAlign = "left";
      for (const line of lines) {
        let px = W / 2 - line.reduce((a, l) => a + l.w, 0) / 2 + 16;
        for (const l of line) {
          alpha(l.k); g.fillStyle = tones[l.k]; g.strokeStyle = ink_; g.lineWidth = 3; g.beginPath(); g.arc(px + 11, y - 9, 11, 0, TAU); g.fill(); g.stroke();
          font(g, 27, TEXT, 700); write(g, l.text, px + 31, y, ink_, 6); px += l.w;
        }
        y += 46;
      }
    }
    g.globalAlpha = 1;
  };
  const fitName = (s) => s.length > 16 ? s.slice(0, 15) + "…" : s;
  const nth = (n) => n + (["th", "st", "nd", "rd"][n % 10 < 4 && (n < 11 || n > 13) ? n % 10 : 0]);
  const remark = () => {
    if (focus < 8 && items[focus]) return [`${fitName(items[focus].name)}: ${share(focus)}`, `${nth(ranks[focus] + 1)} of ${items.length}`];
    if (items.length < 2) return [`${fitName(items[top].name)}!`, "All of it"];
    const two = ranks.indexOf(1), r = items[top].value / items[two].value;
    return [`${fitName(items[top].name)} leads!`, r >= 1.05 ? `${r >= 10 ? Math.round(r) : r.toFixed(1)}× ${fitName(items[two].name)}` : `Just ahead of ${fitName(items[two].name)}`];
  };
  const bubble = (t) => {
    const age = CALM ? 1 : clamp((t - landedAt) / 420, 0, 1); if (!landed || age <= 0) return;
    const pop = CALM ? 1 : 1 + 2.7 * (age - 1) ** 3 + 1.7 * (age - 1) ** 2, [a, b] = remark(), max = SLIM ? 290 : 420;
    g.save(); g.textAlign = "center"; font(g, 29, BIG); const wa = g.measureText(a).width; font(g, 23, TEXT, 700);
    const wide = clamp(Math.max(wa, g.measureText(b).width) + 84, 210, max), cx = W - 46 - wide / 2, cy = 88;
    const k = focus < 8 ? focus : top, s = shapes[k], dx = X(s.x) - cx, dy = Math.max(70, Y(s.y) - cy), d = Math.hypot(dx, dy);
    g.translate(cx, cy); g.scale(pop, pop);
    const tx = clamp(dx / d * 96, -wide * 0.42, wide * 0.42), ty = 78;
    g.beginPath(); g.ellipse(0, 0, wide / 2, 52, 0, 0, TAU);
    const manga = look.id === "manga"; g.fillStyle = manga ? "#fffaf0" : look.id === "liquid" ? "#403858" : "#fbfdfa"; g.strokeStyle = look.ink; g.lineWidth = manga ? 9 : 0;
    const tail = () => { g.beginPath(); g.moveTo(tx * 0.5 - 15, 38); g.lineTo(tx, ty); g.lineTo(tx * 0.5 + 15, 38); };
    if (manga) { g.lineJoin = "round"; g.stroke(); tail(); g.stroke(); g.beginPath(); g.ellipse(0, 0, wide / 2, 52, 0, 0, TAU); }
    g.fill(); tail(); g.fill();
    g.fillStyle = look.ink; g.fillText(fit(g, a, wide - 56, 29, BIG), 0, 2); g.fillText(fit(g, b, wide - 70, 23, TEXT, 700), 0, 31);
    g.restore();
  };
  const impact = (t) => {
    const age = (t - landedAt) / 1000; if (CALM || !landed || age > 1.5) return;
    const s = shapes[top], cx = X(s.x), cy = Y(s.y);
    if (age < 0.6) {                                                   // lines flying out of the landing
      const e = 1 - (1 - age / 0.6) ** 3, r = s.size * S * 0.6 + 70; g.strokeStyle = look.ink; g.lineCap = "round"; g.globalAlpha = (1 - age / 0.6) * (look.id === "manga" ? 0.9 : 0.35);
      for (let i = 0; i < 22; i++) {
        const a = i / 22 * TAU + 0.1, far = r + e * (90 + (i * 37) % 80); g.lineWidth = 2 + (i * 5) % 6;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * (r + e * 60), cy + Math.sin(a) * (r + e * 60)); g.lineTo(cx + Math.cos(a) * far, cy + Math.sin(a) * far); g.stroke();
      }
      g.globalAlpha = 1;
    }
    if (look.id !== "manga") return;
    const grow = age < 0.16 ? 1.7 - age / 0.16 * 0.78 : 0.92 + 0.08 * Math.min(1, (age - 0.16) / 0.1);
    const side = cx > W / 2 ? -1 : 1, off = (s.w || s.size) * S * 0.5 + 150;
    g.save(); g.globalAlpha = clamp((1.5 - age) / 0.35, 0, 1);
    g.translate(clamp(cx + side * off, 210, W - 210), clamp(cy + 10, 260, H - 220)); g.rotate(-0.16); g.transform(1, 0, -0.16, 1, 0, 0); g.scale(grow, grow);
    font(g, SLIM ? 88 : 112, BIG); g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    g.strokeStyle = look.ink; g.lineWidth = 30; g.strokeText(SHOUT[kind], 7, 8); g.strokeStyle = "#fffaf0"; g.lineWidth = 15; g.strokeText(SHOUT[kind], 0, 0);
    g.fillStyle = tones[top]; g.fillText(SHOUT[kind], 0, 0); g.restore();
  };

  // ---------------------------------------------------------------- one frame
  const wake = (time = 3200) => { until = Math.max(until, performance.now() + time); if (!running) { running = true; requestAnimationFrame(tick); } };
  const tick = (t) => {
    if (CALM && performance.now() > until) { running = false; return; }
    requestAnimationFrame(tick);
    if (t - last < 13 || !items.length) return;                        // same speed on 120 Hz screens
    const steps = CALM ? 1 : clamp(Math.min(Math.round((t - last) / 16.7), Math.floor(90 / (ms || 20))), 1, 5); // slow screens catch up
    last = t;
    const time = CALM ? 0 : t / 1000, start = performance.now();
    for (let i = 0; i < steps; i++) x.sw_frame(look.mode, mem.target.at, N * 3, mem.owner.at, N, mem.pos.at, N * 3, mem.pix.at, BW * BH, mem.back.at, BW * BH,
      mem.field.at, FW * FH, mem.who.at, FW * FH, BW, BH, time * look.tempo, mem.colors.at, items.length, focus, mem.anchor.at, MAX * 3, mem.marks.at, MAX * 2);
    const cost = (performance.now() - start) / steps; ms = ms ? ms * 0.95 + cost * 0.05 : cost;

    // Follow the crowd
    const p = view(mem.pos), o = view(mem.owner); let away = 0;
    const sum = actors.map(() => [0, 0]);
    for (let i = 0; i < N; i += 61) { const s = sum[o[i]]; s[0] += p[i * 3]; s[1] += p[i * 3 + 1]; }
    actors.forEach((a, k) => {
      if (!a.n) return; const ox = sum[k][0] / a.n - a.hx, oy = sum[k][1] / a.n - a.hy;
      a.vy = (oy - a.oy) / steps; a.ox = ox; a.oy = oy; away = Math.max(away, Math.hypot(ox, oy));
      a.shown += (items[k].value - a.shown) * (1 - 0.89 ** steps); if (Math.abs(items[k].value - a.shown) < items[k].value * 0.002) a.shown = items[k].value;
    });
    if (!landed && t - born > 250 && (away < 0.025 || t - born > 2200)) { landed = true; landedAt = t; }
    const want = hover < 8 ? hover : pinned; if (want < 8) focus = want;
    dim += ((want < 8 ? 0.68 : 0) - dim) * 0.16; if (want >= 8 && dim < 0.02) focus = 99;

    // Background drifts a little against the chart: the only depth besides the cut-out edge.
    mouse.px += ((mouse.in ? mouse.x / W - 0.5 : 0) - mouse.px) * 0.05; mouse.py += ((mouse.in ? mouse.y / H - 0.5 : 0) - mouse.py) * 0.05;
    const px = CALM ? 0 : -mouse.px * 26, py = CALM ? 0 : -mouse.py * 18;
    g.drawImage(decor, px - 20, py - 12, W + 40, H + 24);
    const hit = (t - landedAt) / 1000, shake = !CALM && look.id === "manga" && landed && hit < 0.35 ? Math.sin(hit * 70) * 8 * (1 - hit / 0.35) : 0;
    g.save(); g.translate(0, shake);
    g.drawImage(plate, 0, 0);
    if (kind === 0 && landed && items.length > 1) arms(shapes[top], actors[top], t);
    if (ink) {
      ink.draw(view(mem.field), view(mem.who), { time, depth: kind === 4 ? 0.45 : 1, floor: kind === 0 ? cam.floor : 1e5, look: style, focus, dim, colors: tones, ranks: Array.from({ length: 8 }, (_, k) => ranks[k] ?? k), ink: look.ink, paper: look.paper });
      g.drawImage(ink.canvas, 0, 0);
    } else {
      plain.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(x.memory.buffer, mem.pix.at, BW * BH * 4), BW, BH), 0, 0);
      g.globalCompositeOperation = look.id === "liquid" ? "lighten" : "darken"; g.drawImage(plain, 0, 0, W, H); g.globalCompositeOperation = "source-over";
    }
    const settled = clamp((t - born - 250) / 300, 0, 1);
    if (kind < 4) shapes.forEach((s, k) => {
      const a = actors[k]; g.globalAlpha = settled * (focus < 8 && focus !== k ? 1 - dim : 1);
      face(k, X(s.x + a.ox), Y(s.y + a.oy), Math.min(s.size * S * 0.72, 150), t, a, !landed || Math.abs(a.vy) > 0.006);
    });
    else cam.seats.forEach((s, c) => {
      g.globalAlpha = (landed ? clamp((t - landedAt) / 300, 0, 1) : 0) * (focus < 8 && focus !== s.k ? 1 - dim : 1);
      const r = cam.step * S, look_ = CALM ? 0 : Math.sin(t / 900 + c * 1.7) * r * 0.03;
      if (!CALM && (t + c * 733) % 3900 < 130) return;
      const ey = Y(s.y + Math.sin(time * look.tempo * 3 + s.x * 14) * 0.011); // same wave Blood applies to the cells
      for (const d of [-1, 1]) {
        g.fillStyle = look.id === "manga" ? "#fffaf0" : look.eye; g.beginPath(); g.ellipse(X(s.x) + d * r * 0.13, ey, r * 0.095, r * 0.13, 0, 0, TAU); g.fill();
        g.fillStyle = look.id === "manga" ? look.eye : "#fff"; g.beginPath(); g.arc(X(s.x) + d * r * 0.13 + look_, ey - (look.id === "manga" ? 0 : r * 0.04), r * (look.id === "manga" ? 0.055 : 0.035), 0, TAU); g.fill();
      }
    });
    g.globalAlpha = 1;
    labels(); impact(t); bubble(t);
    g.restore();
    document.documentElement.toggleAttribute("data-settled", landed && t - landedAt > 1600 && actors.every((a, k) => a.shown === items[k].value));
    if (t - said > 700) {
      said = t; $("stat").textContent = `${N.toLocaleString("en")} cells, moved by Blood 0.0.29 in ${ms.toFixed(1)} ms a frame on this device. This is a demo. Your data stays in this browser.`;
    }
  };

  // ---------------------------------------------------------------- controls
  const press = (nav, at) => [...$(nav).children].forEach((b, i) => b.setAttribute("aria-pressed", i === at));
  const button = (parent, label, run, icon) => {
    const b = document.createElement("button"); b.type = "button";
    if (icon) b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${icon}"/></svg>`;
    b.append(label); b.onclick = run; $(parent).append(b); return b;
  };
  const remember = () => { try { localStorage.setItem("bloody", JSON.stringify({ title: $("title").value, text: $("text").value, kind, col, sorted, style })); } catch {} };
  const pin = (k) => { pinned = pinned === k ? 99 : k; press("legend", pinned); if (pinned < 8) hop(k); wake(); };

  const stage = (pour) => { layout(); leap(pour); repaint(); born = performance.now(); landed = false; wake(); };
  const show = (pour) => {
    const list = rows.map((r) => ({ name: r.name, value: r.values[col] })).filter((r) => r.value > 0);
    if (sorted) list.sort((a, b) => b.value - a.value);
    $("note").textContent = !list.length ? "Paste two columns: a name and a number."
      : unsure ? "Commas were read as thousands. To chart several columns, add a header row."
      : list.length > MAX ? `The ${list.length - MAX + 1} smallest rows are grouped as Other.` : "";
    if (!list.length) return;
    items = Data.group(list); total = items.reduce((a, i) => a + i.value, 0); pinned = hover = focus = 99; dim = 0;
    const order = items.map((_, k) => k).sort((a, b) => items[b].value - items[a].value);
    ranks = items.map((_, k) => order.indexOf(k)); top = order[0]; low = order.at(-1);
    dress();
    $("legend").replaceChildren();
    items.forEach((it, k) => {
      const b = button("legend", "", () => pin(k)), dot = document.createElement("i"); dot.style.background = tones[k]; b.setAttribute("aria-pressed", "false");
      b.append(dot, Object.assign(document.createElement("span"), { textContent: it.name }), Object.assign(document.createElement("em"), { textContent: share(k) }));
      b.onpointerenter = (e) => { if (e.pointerType === "mouse") { hover = k; wake(); } }; b.onpointerleave = () => { hover = 99; wake(); };
    });
    describe(); stage(pour); remember();
  };
  const describe = () => canvas.setAttribute("aria-label", `${KINDS[kind]} chart, ${$("title").value}. ` + items.map((it, k) => `${it.name}: ${it.value.toLocaleString("en")}, ${share(k)}`).join("; "));
  const dress = () => {                                                // manga tones follow rank, so red is always the winner
    tones = Array.from({ length: MAX }, (_, k) => look.tones[look.id === "manga" ? ranks[k] ?? k : k]);
    view(mem.colors).set(tones.map(abgr)); view(mem.back).fill(abgr(look.paper)); document.documentElement.dataset.look = look.id;
    [...$("legend").children].forEach((b, k) => { b.firstElementChild.style.background = tones[k]; });
  };
  const load = (pour) => {
    ({ heads, rows, unsure } = Data.read($("text").value)); if (col >= heads.length) col = 0;
    $("cols").replaceChildren();
    heads.forEach((h, i) => button("cols", h, () => { col = i; press("cols", i); show(); }));
    press("cols", col); show(pour);
  };
  const take = (text, name) => { $("title").value = name; $("text").value = text; col = 0; press("samples", Object.keys(Data.SAMPLES).indexOf(name)); load(true); };
  const choose = (i) => { kind = i; press("kinds", i); pinned = 99; press("legend", 99); if (items.length) { describe(); stage(); } remember(); };

  const ORDER = [1, 2, 0];                                             // shown Manga, Liquid, Cells; saved by original index
  const wear = (i) => { style = i; look = LOOKS[i]; press("styles", ORDER.indexOf(i)); dress(); if (items.length) stage(true); remember(); };
  ORDER.forEach((i) => button("styles", LOOKS[i].name, () => wear(i)));
  KINDS.forEach((name, i) => button("kinds", name, () => choose(i), ICONS[i]));
  Object.entries(Data.SAMPLES).forEach(([name, text]) => button("samples", name, () => take(text, name)));
  $("text").oninput = () => { if ($("title").value in Data.SAMPLES) $("title").value = "My data"; press("samples", -1); load(); };
  $("title").oninput = () => { repaint(); wake(); remember(); };
  $("sort").onclick = () => { sorted = !sorted; $("sort").setAttribute("aria-pressed", sorted); show(); };

  // Pointer: Blood's own buffer says which shape is under it.
  const locate = (e) => {
    const r = canvas.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width * W, ny = (e.clientY - r.top) / r.height * H;
    const q = clamp(Math.floor(ny / H * FH), 0, FH - 1) * FW + clamp(Math.floor(nx / W * FW), 0, FW - 1);
    return { nx, ny, k: view(mem.field)[q] >= 12 ? view(mem.who)[q] : 99 };
  };
  canvas.onpointermove = (e) => {
    const { nx, ny, k } = locate(e);
    if (mouse.in && landed) stir((nx - W / 2) / S, (H * 0.56 - ny) / S, (nx - mouse.x) / S, (mouse.y - ny) / S);
    mouse.x = nx; mouse.y = ny; mouse.in = true; if (e.pointerType === "mouse") hover = k; wake();
  };
  canvas.onpointerleave = () => { mouse.in = false; hover = 99; wake(); };
  canvas.onclick = (e) => { const { k } = locate(e); if (k < 8) pin(k); else if (pinned < 8) pin(pinned); };

  // ---------------------------------------------------------------- in and out
  const save = (blob, name) => { const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); };
  const flash = (id, text) => { const b = $(id), old = b.dataset.label ??= b.textContent; b.textContent = text; setTimeout(() => { b.textContent = old; }, 1800); };
  $("png").onclick = () => canvas.toBlob((b) => save(b, "bloody.png"));
  $("copy").onclick = async () => {
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": new Promise((ok) => canvas.toBlob(ok)) })]); flash("copy", "Copied"); }
    catch { flash("copy", "Copy not allowed"); }
  };
  $("rec").onclick = () => {
    if (!window.MediaRecorder || !canvas.captureStream) return flash("rec", "Not supported here");
    const was = kind, parts = [], r = new MediaRecorder(canvas.captureStream(60), { videoBitsPerSecond: 14e6 });
    r.ondataavailable = (e) => parts.push(e.data);
    r.onstop = () => { save(new Blob(parts, { type: r.mimeType }), r.mimeType.includes("mp4") ? "bloody.mp4" : "bloody.webm"); $("rec").disabled = false; $("rec").textContent = "Record video"; choose(was); };
    $("rec").disabled = true; $("rec").textContent = "Recording"; r.start();
    KINDS.forEach((_, i) => setTimeout(() => choose(i), i * 2600)); setTimeout(() => r.stop(), KINDS.length * 2600);
  };
  addEventListener("dragover", (e) => e.preventDefault());
  addEventListener("drop", async (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) take(await f.text(), f.name.replace(/\.[^.]+$/, "")); });
  addEventListener("paste", (e) => { if (e.target.matches("input,textarea")) return; const t = e.clipboardData.getData("text"); if (t.trim()) take(t, "My data"); });

  // ---------------------------------------------------------------- start
  let old = null; try { old = JSON.parse(localStorage.getItem("bloody")); } catch {}
  const ask = new URLSearchParams(location.search);                    // ?style=liquid&chart=2
  if (old) { sorted = !!old.sorted; style = LOOKS[old.style] ? old.style : 1; col = old.col | 0; kind = KINDS[old.kind] ? old.kind : 0; }
  const asked = LOOKS.findIndex((l) => l.id === ask.get("style")); if (asked >= 0) style = asked;
  if (KINDS[ask.get("chart")]) kind = +ask.get("chart");
  look = LOOKS[style]; $("sort").setAttribute("aria-pressed", sorted); press("kinds", kind); press("styles", ORDER.indexOf(style));
  if (old?.text) { $("title").value = old.title; $("text").value = old.text; press("samples", Object.keys(Data.SAMPLES).indexOf(old.title)); load(); }
  else take(Data.SAMPLES["Blood stock"], "Blood stock");
  Promise.all([document.fonts.load(`40px ${BIG}`, "Aドンぐるぽよザーッわら!"), document.fonts.load(`700 20px ${TEXT}`)]).then(() => { repaint(); wake(); }).catch(() => {});
})().catch((e) => { console.error(e); document.getElementById("stat").textContent = "Could not start: " + e.message; });
