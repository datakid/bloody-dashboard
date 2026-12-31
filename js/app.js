import { CHARTS } from "./charts.js";
import { SAMPLES, formatNumber, parseData } from "./data.js";
import { startEngine } from "./engine.js";
import { exportAs, videoType } from "./export.js";
import { Scene, THEMES, clamp, css, findHit, paintCanvas } from "./paint.js";

const KEY = "bloody-dashboard";
const VIEW = { yaw: 0.58, pitch: 0.46 };
const $ = (id) => document.getElementById(id);
const canvas = $("chart");
const g = canvas.getContext("2d");
const probe = document.createElement("canvas").getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)");

const recall = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
};

const saved = recall();
const state = {
  data: null,
  chart: CHARTS.some((c) => c.id === saved.chart) ? saved.chart : "towers",
  theme: saved.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day"),
  sel: { row: 0, series: 0 },
  was: { row: 0, series: 0 },
  camera: { ...VIEW },
  intro: 0,
  blend: 1,
  spin: 0,
};
let engine;
let scene = new Scene(1, 1);
let queued = false;
let last = 0;
let drag = null;
let typing = 0;

const remember = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ text: $("text").value, title: $("title").value, chart: state.chart, theme: state.theme }));
  } catch {
    return;
  }
};

const chartNow = () => {
  const wanted = CHARTS.find((c) => c.id === state.chart);
  return wanted.blocked(state.data) ? CHARTS[0] : wanted;
};

const context = (extra) => {
  const { sel, was } = state;
  const blend = extra.blend ?? 1;
  const share = (now, before) => clamp((now ? blend : 0) + (before ? 1 - blend : 0));
  return {
    engine,
    data: state.data,
    theme: THEMES[state.theme],
    sel,
    was,
    camera: state.camera,
    intro: 1,
    ...extra,
    blend,
    heat: (r, s) => share(r === sel.row && s === sel.series, r === was.row && s === was.series),
    warmth: (s) => share(s === sel.series, s === was.series),
  };
};

const draw = () => {
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width || !height) return;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  scene = new Scene(width, height);
  const frame = { x: 8, y: 16, w: width - 16, h: height - 28 };
  chartNow().draw(scene, context({ frame, intro: state.intro, blend: state.blend }));
  paintCanvas(g, scene, ratio);
};

const tick = (now) => {
  queued = false;
  const dt = last ? Math.min(now - last, 50) : 16;
  last = now;
  state.intro = still.matches ? 1 : Math.min(1, state.intro + dt / 1500);
  state.blend = still.matches ? 1 : Math.min(1, state.blend + dt / 300);
  if (!drag && state.spin) {
    state.camera.yaw += state.spin * dt;
    state.spin *= Math.exp(-dt / 260);
    if (still.matches || Math.abs(state.spin) < 0.00004) state.spin = 0;
  }
  draw();
  if (state.intro < 1 || state.blend < 1 || (state.spin && !drag)) redraw();
  else last = 0;
};

const redraw = () => {
  if (queued || !engine || !state.data) return;
  queued = true;
  requestAnimationFrame(tick);
};

const drawPicker = () => {
  const active = chartNow();
  for (const chart of CHARTS) {
    const button = $("picker").querySelector(`[data-chart="${chart.id}"]`);
    const [small, why] = button.children;
    const reason = chart.blocked(state.data);
    button.disabled = Boolean(reason);
    button.setAttribute("aria-pressed", String(chart === active));
    small.hidden = Boolean(reason);
    why.hidden = !reason;
    why.textContent = reason;
    if (reason || !small.clientWidth) continue;
    const width = small.clientWidth;
    const height = small.clientHeight;
    Object.assign(small, { width: width * 2, height: height * 2 });
    const mini = new Scene(width, height);
    chart.draw(mini, context({ mini: true, camera: VIEW, frame: { x: 5, y: 5, w: width - 10, h: height - 10 } }));
    paintCanvas(small.getContext("2d"), mini, 2);
  }
  canvas.classList.toggle("turns", Boolean(active.deep));
  $("hint").textContent = active.deep ? "Drag to turn. Click a shape to highlight it." : "Click a shape to highlight it.";
};

const describe = () => {
  const { labels, series } = state.data;
  const { row, series: s } = state.sel;
  const { values, name } = series[s];
  const stats = engine.summary(Float64Array.from(values));
  const value = values[row];
  const strong = document.createElement("strong");
  strong.textContent = `${labels[row]}${series.length > 1 ? `, ${name}` : ""}: ${formatNumber(value)}`;
  let note = "";
  if (values.length > 1 && stats.min !== stats.max) {
    if (value === stats.max) note = "the highest";
    else if (value === stats.min) note = "the lowest";
    else if (stats.min >= 0) {
      const gap = Math.round((value / stats.mean - 1) * 100);
      note = gap ? `${Math.abs(gap)}% ${gap > 0 ? "above" : "below"} average` : "right on average";
    } else note = `average ${formatNumber(stats.mean)}`;
  }
  $("readout").replaceChildren(strong, note ? `  ${note}` : "");
  canvas.setAttribute("aria-label", `${chartNow().name} chart: ${$("title").value}. Arrow keys move the highlight.`);
  for (const [i, button] of [...$("series").children].entries()) button.setAttribute("aria-pressed", String(i === s));
};

const select = (row, series) => {
  if (row === state.sel.row && series === state.sel.series) return;
  state.was = state.sel;
  state.sel = { row, series };
  state.blend = 0;
  describe();
  redraw();
};

const refresh = () => {
  drawPicker();
  describe();
  redraw();
};

const say = (message) => {
  $("message").textContent = message;
};

const load = (text, replay = true) => {
  try {
    state.data = parseData(text);
  } catch (error) {
    say(error instanceof SyntaxError ? "That JSON is not finished or has a typo." : error.message);
    return false;
  }
  const { series, labels, notes } = state.data;
  say(notes.join(" "));
  if (replay) {
    let best = { row: 0, series: 0 };
    series.forEach((s, i) => s.values.forEach((v, r) => {
      if (v > series[best.series].values[best.row]) best = { row: r, series: i };
    }));
    state.sel = best;
    state.intro = 0;
  } else {
    state.sel = { row: Math.min(state.sel.row, labels.length - 1), series: Math.min(state.sel.series, series.length - 1) };
  }
  state.was = state.sel;
  state.blend = 1;
  $("series").replaceChildren(
    ...(series.length > 1 ? series : []).map((s, i) => {
      const button = Object.assign(document.createElement("button"), { type: "button", textContent: s.name });
      button.addEventListener("click", () => {
        select(state.sel.row, i);
        drawPicker();
      });
      return button;
    }),
  );
  refresh();
  return true;
};

const replace = (text, title) => {
  $("text").value = text;
  $("title").value = title;
  load(text);
  remember();
};

const openFile = async (file) => {
  if (!file) return;
  if (file.size > 5000000) {
    say("That file is over 5 MB. Try a smaller one.");
    return;
  }
  const text = await file.text();
  if (text.includes("\u0000")) {
    say("That file is not text. Save it as CSV first.");
    return;
  }
  replace(text, file.name.replace(/\.[^.]+$/, ""));
};

const applyTheme = () => {
  document.documentElement.dataset.theme = state.theme;
  $("theme").textContent = state.theme === "day" ? "Night" : "Day";
};

const shot = () => {
  const chart = chartNow();
  const title = $("title").value.trim() || "Untitled";
  const theme = THEMES[state.theme];
  return {
    title,
    chart: chart.id,
    data: state.data,
    ground: theme.ground,
    build: ({ width, height, intro = 1, turn = 0 }) => {
      const base = 1120;
      const out = new Scene(base, (height / width) * base);
      out.text(40, 58, title, { size: 32, weight: 800, font: "display", fill: css(theme.ink) });
      if (state.data.series.length > 1 && chart.solo) {
        out.text(40, 84, state.data.series[state.sel.series].name, { size: 17, weight: 600, fill: css(theme.soft) });
      }
      const camera = { ...state.camera, yaw: state.camera.yaw + turn };
      chart.draw(out, context({ intro, camera, frame: { x: 40, y: 104, w: base - 80, h: out.height - 136 } }));
      return out;
    },
  };
};

const point = (event) => {
  const box = canvas.getBoundingClientRect();
  return [event.clientX - box.left, event.clientY - box.top];
};

const showTip = (event) => {
  const [x, y] = point(event);
  const hit = findHit(probe, scene, x, y);
  canvas.classList.toggle("over", Boolean(hit));
  $("tip").hidden = !hit;
  if (!hit) return;
  const { labels, series } = state.data;
  $("tip").textContent = `${labels[hit.row]}${series.length > 1 ? `, ${series[hit.series].name}` : ""}: ${formatNumber(series[hit.series].values[hit.row])}`;
  const left = clamp(x + 14, 0, canvas.clientWidth - $("tip").offsetWidth);
  $("tip").style.transform = `translate(${left}px, ${Math.max(0, y - 42)}px)`;
};

const endDrag = () => {
  drag = null;
  canvas.classList.remove("turning");
};

const listen = () => {
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    drag = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, time: event.timeStamp, moved: false };
    state.spin = 0;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag) {
      if (event.pointerType === "mouse") showTip(event);
      return;
    }
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 5) drag.moved = true;
    if (!drag.moved || !chartNow().deep) return;
    canvas.classList.add("turning");
    $("tip").hidden = true;
    const step = (event.clientX - drag.x) * 0.007;
    state.camera.yaw += step;
    if (event.pointerType === "mouse") state.camera.pitch = clamp(state.camera.pitch + (event.clientY - drag.y) * 0.005, 0.12, 1.25);
    state.spin = clamp(step / Math.max(event.timeStamp - drag.time, 8), -0.006, 0.006);
    Object.assign(drag, { x: event.clientX, y: event.clientY, time: event.timeStamp });
    redraw();
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!drag) return;
    const { moved, time } = drag;
    endDrag();
    if (event.timeStamp - time > 80) state.spin = 0;
    if (!moved) {
      const hit = findHit(probe, scene, ...point(event));
      if (hit) select(hit.row, hit.series);
    }
    redraw();
  });
  canvas.addEventListener("pointercancel", () => {
    state.spin = 0;
    endDrag();
  });
  canvas.addEventListener("pointerleave", () => {
    $("tip").hidden = true;
  });
  canvas.addEventListener("dblclick", () => {
    if (!chartNow().deep) return;
    Object.assign(state.camera, VIEW);
    redraw();
  });
  canvas.addEventListener("keydown", (event) => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (event.shiftKey) {
      if (!chartNow().deep) return;
      state.camera.yaw += move[0] * 0.12;
      state.camera.pitch = clamp(state.camera.pitch + move[1] * 0.08, 0.12, 1.25);
      redraw();
      return;
    }
    const { labels, series } = state.data;
    select(clamp(state.sel.row + move[0], 0, labels.length - 1), clamp(state.sel.series + move[1], 0, series.length - 1));
  });

  $("text").addEventListener("input", (event) => {
    const pasted = event.inputType === "insertFromPaste";
    if (pasted && SAMPLES.some((s) => s.name === $("title").value)) $("title").value = "My data";
    $("sample").value = "";
    clearTimeout(typing);
    typing = setTimeout(() => {
      if (load($("text").value, pasted)) remember();
    }, pasted ? 0 : 250);
  });
  $("title").addEventListener("input", () => {
    describe();
    remember();
  });
  $("file").addEventListener("change", async (event) => {
    await openFile(event.target.files[0]);
    event.target.value = "";
    $("sample").value = "";
  });
  $("sample").addEventListener("change", (event) => {
    const sample = SAMPLES[Number(event.target.value)];
    if (event.target.value !== "" && sample) replace(sample.text, sample.name);
  });
  $("theme").addEventListener("click", () => {
    state.theme = state.theme === "day" ? "night" : "day";
    applyTheme();
    refresh();
    remember();
  });
  addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    document.body.classList.add("dropping");
  });
  addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) document.body.classList.remove("dropping");
  });
  addEventListener("drop", (event) => {
    document.body.classList.remove("dropping");
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    openFile(event.dataTransfer.files[0]);
  });
  document.addEventListener("click", (event) => {
    if (!$("export").contains(event.target)) $("export").open = false;
  });
  $("export").addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    $("export").open = false;
    $("export").querySelector("summary").focus();
  });
  $("export").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-export]");
    if (!button) return;
    const label = $("export").querySelector("summary");
    $("export").open = false;
    const buttons = [...$("export").querySelectorAll("[data-export]")].filter((b) => !b.disabled);
    buttons.forEach((b) => (b.disabled = true));
    try {
      await exportAs(button.dataset.export, shot(), (left) => {
        label.textContent = `Recording ${left}`;
      });
      say("");
    } catch (error) {
      say(`Export did not work. ${error.message}`);
    } finally {
      label.textContent = "Export";
      buttons.forEach((b) => (b.disabled = false));
    }
  });
};

const start = async () => {
  applyTheme();
  for (const [i, sample] of SAMPLES.entries()) $("sample").append(new Option(sample.name, i));
  for (const chart of CHARTS) {
    const button = Object.assign(document.createElement("button"), { type: "button" });
    button.dataset.chart = chart.id;
    const why = Object.assign(document.createElement("span"), { className: "why", hidden: true });
    button.append(document.createElement("canvas"), why, chart.name);
    button.addEventListener("click", () => {
      state.chart = chart.id;
      state.intro = 0;
      state.spin = 0;
      refresh();
      remember();
    });
    $("picker").append(button);
  }
  const video = videoType();
  $("video-kind").textContent = video ? video.extension.toUpperCase() : "Not supported here";
  document.querySelector('[data-export="video"]').disabled = !video;

  const [core] = await Promise.all([
    startEngine(),
    Promise.race([
      Promise.all(["800 20px Anybody", "600 14px 'Hanken Grotesk'"].map((f) => document.fonts.load(f))).catch(() => []),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]),
  ]);
  engine = core.engine;
  $("engine").textContent = core.live
    ? `This is a demo. Its chart maths is running in Blood ${core.version}, compiled to WebAssembly.`
    : `This is a demo, running on JavaScript right now. ${core.reason}`;

  $("title").value = saved.title ?? SAMPLES[0].name;
  $("text").value = saved.text ?? SAMPLES[0].text;
  if (!load($("text").value)) replace(SAMPLES[0].text, SAMPLES[0].name);
  listen();
  new ResizeObserver(redraw).observe($("view"));
  new ResizeObserver(() => drawPicker()).observe($("picker"));
  document.fonts.ready.then(redraw);
};

start();

