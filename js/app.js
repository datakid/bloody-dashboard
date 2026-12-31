import { drawDish, drawTrend, fit, periodAt, settle } from "./charts.js";
import { SAMPLES, formatNumber, shareOut, toModel } from "./data.js";
import { NAMES, startEngine } from "./engine.js";
import { exportAs, videoType } from "./export.js";
import { FONT, THEMES, add, flowSvg, layoutFlow, makeCells, moveCells, paintFlow, partColors, partsOf, reach, readShape, through, toneOf } from "./flow.js";

const KEY = "bloody-dashboard";
const ROW = 46;
const KERNELS = {
  bd_flow: ["Sizes and stacks the flow", "flow"],
  bd_drift: ["Moves every cell along it", "drift"],
  bd_surface: ["Smooths the curve over time", "surface"],
  bd_order: ["Ranks the bars", "order_faces"],
  bd_pack: ["Settles the hundred cells", "pack"],
  bd_summary: ["Finds the lows and highs", "summary"],
};
const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const chart = $("chart");
const probe = document.createElement("canvas").getContext("2d");
const measure = (text) => {
  probe.font = `600 14px ${FONT}`;
  return probe.measureText(text).width;
};
const still = matchMedia("(prefers-reduced-motion: reduce)");

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
})();

let core;
let engine;
let dish;
let model;
let shape;
let shown;
let target;
let cells;
let scene;
let source = "";
const state = {
  theme: saved.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day"),
  period: -1, picked: null, playing: false, held: 0, reveal: 0, moving: !still.matches, visible: true,
};
let queued = false;
let last = 0;

const theme = () => THEMES[state.theme];
const amountsFor = (period) => model.links.map((l) => (period < 0 ? l.values.reduce((a, b) => a + b, 0) : l.values[period]));
const totalOf = (values) => add(values, shape.starts.flatMap((i) => shape.outof[i]));

const remember = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ text: $("text").value, title: $("title").value, theme: state.theme }));
  } catch {
    // Private windows can refuse storage. The page still works without it.
  }
};

const aim = () => {
  const top = state.period < 0 ? totalOf(amountsFor(-1)) : Math.max(...model.periods.map((_, p) => totalOf(amountsFor(p))));
  target = Float64Array.from(amountsFor(state.period), (v) => v / (top || 1));
};

const compose = (width, height) => layoutFlow({
  engine, model, shape, shown, actual: amountsFor(state.period), theme: theme(), width, height, measure, active: reach(model, shape, state.picked),
});

const tick = (now) => {
  queued = false;
  const dt = last ? Math.min(now - last, 50) : 16;
  last = now;
  let busy = state.playing;
  if (state.playing) {
    state.held += dt;
    if (state.held > 1000) {
      state.held = 0;
      if (state.period + 1 >= model.periods.length) {
        state.playing = false;
        goTo(-1);
      } else goTo(state.period + 1);
    }
  }
  const ease = still.matches ? 1 : 1 - Math.exp(-dt / 150);
  let far = 0;
  shown.forEach((v, i) => {
    far = Math.max(far, Math.abs(target[i] - v));
    shown[i] = v + (target[i] - v) * ease;
  });
  if (far > 0.0002) busy = true;
  else shown.set(target);
  state.reveal = still.matches ? 1 : Math.min(1, state.reveal + dt / 1300);
  if (state.reveal < 1) busy = true;
  const { g, width, height } = fit(chart);
  if (width) {
    scene = compose(width, height - 8);
    moveCells(engine, cells, shown, scene.lanes, state.moving ? dt : 0);
    g.translate(0, 4);
    paintFlow(g, scene, theme(), cells, 1 - (1 - state.reveal) ** 3);
  }
  if (busy || (state.moving && state.visible)) wake();
  else last = 0;
};

const wake = () => {
  if (queued || !model) return;
  queued = true;
  requestAnimationFrame(tick);
};

const rowsShown = () => (shape.ends.length > 1 ? shape.ends : shape.starts);

const describe = (values) => {
  const { picked, period } = state;
  const when = period < 0 ? "" : `${model.periods[period]}: `;
  if (picked !== null) {
    const amount = through(shape, values, picked);
    const total = totalOf(values);
    const share = total ? `, ${Math.round((amount / total) * 100)}% of everything` : "";
    $("readout").replaceChildren(when, make("strong", { textContent: model.nodes[picked].name }), ` ${formatNumber(amount)}${share}`);
    return;
  }
  const rows = rowsShown();
  const sizes = Float64Array.from(rows, (i) => through(shape, values, i));
  const top = engine.rank(sizes)[0];
  const total = totalOf(values);
  const most = total ? ` in total. ${model.nodes[rows[top]].name} is the largest, ${Math.round((sizes[top] / total) * 100)}%.` : " in total.";
  $("readout").replaceChildren(when, make("strong", { textContent: formatNumber(total) }), most);
};

const drawRank = (values) => {
  const rows = rowsShown();
  const sizes = Float64Array.from(rows, (i) => through(shape, values, i));
  const order = engine.rank(sizes);
  const top = sizes[order[0]] || 1;
  order.forEach((r, place) => {
    const item = $("rank").children[r];
    const [button] = item.children;
    item.style.transform = `translateY(${place * ROW}px)`;
    item.style.visibility = place < 10 ? "" : "hidden";
    button.setAttribute("aria-pressed", String(rows[r] === state.picked));
    button.children[1].textContent = formatNumber(sizes[r]);
    const keys = shape.into[rows[r]].length ? shape.into[rows[r]] : shape.outof[rows[r]];
    keys.forEach((k, i) => {
      const piece = button.children[2].children[i];
      piece.style.width = `${(values[k] / top) * 100}%`;
      piece.style.background = toneOf(theme(), shape.linkTone[k]);
    });
  });
};

const drawLinked = () => {
  const values = amountsFor(state.period);
  const parts = partsOf(model, shape, state.picked);
  const colors = partColors(theme(), parts);
  const sizes = parts.map((p) => add(values, p.links));
  const whole = sizes.reduce((a, b) => a + b, 0);
  const counts = whole ? shareOut(100, sizes) : sizes.map(() => 0);
  describe(values);
  drawRank(values);
  drawDish($("cells"), { theme: theme(), cells: dish, counts, colors });
  $("dish-head").textContent = state.picked === null ? "Out of every 100" : `Out of every 100 in ${model.nodes[state.picked].name}`;
  $("legend").replaceChildren(...parts.map((p, i) => {
    const dot = make("i");
    dot.style.background = colors[i];
    return make("li", {}, dot, make("b", { textContent: counts[i] || !sizes[i] ? counts[i] : "<1" }), make("span", { textContent: p.name }));
  }).slice(0, 8));
  if (model.periods.length > 1) {
    drawTrend($("trend"), {
      engine, theme: theme(), colors, periods: model.periods, period: state.period,
      rows: parts.map((p) => model.periods.map((_, m) => p.links.reduce((sum, k) => sum + model.links[k].values[m], 0))),
    });
    $("trend").setAttribute("aria-valuemax", model.periods.length);
    $("trend").setAttribute("aria-valuenow", state.period + 1);
    $("trend").setAttribute("aria-valuetext", state.period < 0 ? "All periods" : model.periods[state.period]);
    $("heat").querySelectorAll("i").forEach((i) => i.classList.toggle("now", Number(i.dataset.period) === state.period));
  }
  $("play").textContent = state.playing ? "Pause" : "Play";
  $("whole").disabled = state.period < 0;
  chart.setAttribute("aria-label", `Flow chart: ${$("title").value}. Left and right arrows pick a part, Escape clears it.`);
};

const goTo = (period) => {
  state.period = period;
  aim();
  drawLinked();
  wake();
};

const choose = (node) => {
  state.picked = node === state.picked ? null : node;
  drawLinked();
  wake();
};

const buildLinked = () => {
  const rows = rowsShown();
  $("rank-head").textContent = rows === shape.ends ? "Where it ends up" : "Where it comes from";
  $("rank").style.height = `${Math.min(10, rows.length) * ROW}px`;
  $("rank").replaceChildren(...rows.map((i) => {
    const keys = shape.into[i].length ? shape.into[i] : shape.outof[i];
    const button = make("button", { type: "button" }, make("span", { textContent: model.nodes[i].name }), make("span"), make("div", { className: "bar" }, ...keys.map(() => make("i"))));
    button.addEventListener("click", () => choose(i));
    return make("li", {}, button);
  }));

  const many = model.periods.length > 1;
  $("time").hidden = !many;
  $("heat-panel").hidden = !many;
  if (!many) return;
  $("heat").style.gridTemplateColumns = `minmax(64px, 104px) repeat(${model.periods.length}, minmax(0, 1fr))`;
  const months = model.periods.map((_, p) => amountsFor(p));
  const shortTicks = model.periods.length <= 16;
  $("heat").replaceChildren(
    ...rows.slice(0, 10).flatMap((i) => {
      const row = Float64Array.from(months, (values) => through(shape, values, i));
      const { min, max } = engine.summary(row);
      return [
        make("span", { className: "name", textContent: model.nodes[i].name }),
        ...Array.from(row, (v, p) => {
          const cell = make("i", { title: `${model.nodes[i].name}, ${model.periods[p]}: ${formatNumber(v)}` });
          cell.dataset.period = p;
          cell.style.background = `color-mix(in srgb, var(--red) ${max > min ? 10 + ((v - min) / (max - min)) * 90 : 55}%, var(--raised))`;
          return cell;
        }),
      ];
    }),
    make("span"),
    ...model.periods.map((p) => make("span", { className: "tick", textContent: shortTicks ? p.slice(0, model.periods.length > 8 ? 1 : 3) : "" })),
  );
};

const say = (text) => ($("message").textContent = text);

const load = (text) => {
  let next;
  try {
    next = toModel(text);
  } catch (error) {
    say(error instanceof SyntaxError ? "That JSON is not finished or has a typo." : error.message);
    return false;
  }
  model = next;
  shape = readShape(model);
  Object.assign(state, { period: -1, picked: null, playing: false, held: 0, reveal: 0 });
  aim();
  shown = Float64Array.from(target);
  cells = makeCells(innerWidth < 700 ? 420 : 1100, shown);
  say(model.notes.join(" "));
  buildLinked();
  drawLinked();
  wake();
  return true;
};

const replace = (text, title) => {
  $("text").value = text;
  $("title").value = title;
  const ok = load(text);
  if (ok) remember();
  return ok;
};

const openFile = async (file) => {
  if (!file) return;
  const text = file.size > 5000000 ? null : await file.text();
  if (text === null) say("That file is over 5 MB. Try a smaller one.");
  else if (text.includes("\u0000")) say("That file is not text. Save it as CSV first.");
  else if (replace(text, file.name.replace(/\.[^.]+$/, ""))) $("sample").value = "";
  if ($("message").textContent && !$("data").open) $("data").showModal();
};

const applyTheme = () => {
  document.documentElement.dataset.theme = state.theme;
  $("theme").textContent = state.theme === "day" ? "Night" : "Day";
};

const shot = () => {
  const [base, high, left, top] = [1120, 630, 40, 96];
  const title = $("title").value.trim() || "Untitled";
  const still = compose(base - left * 2, high - top - 40);
  const own = makeCells(1100, shown);
  moveCells(engine, own, shown, still.lanes, 0);
  return {
    title,
    model,
    svg: () => flowSvg(still, theme(), own, title, left, top, base, high),
    paint(g, width, reveal, dt) {
      const scale = width / base;
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.globalAlpha = 1;
      g.fillStyle = theme().ground;
      g.fillRect(0, 0, base, high);
      g.fillStyle = theme().ink;
      g.font = "800 34px Gabarito, sans-serif";
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillText(title, left, 58);
      g.translate(left, top);
      moveCells(engine, own, shown, still.lanes, dt);
      paintFlow(g, still, theme(), own, reveal);
    },
  };
};

const hitAt = (event) => {
  const box = chart.getBoundingClientRect();
  const x = event.clientX - box.left;
  const y = event.clientY - box.top - 4;
  const node = scene?.boxes.findIndex((b) => x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 4 && y <= b.y + b.h + 4) ?? -1;
  const link = node < 0 ? (scene?.bands.findIndex((b) => probe.isPointInPath(new Path2D(b.d), x, y)) ?? -1) : -1;
  return { x, y, node, link };
};

const showCode = (name) => {
  for (const button of $("kernels").children) button.setAttribute("aria-pressed", String(button.dataset.kernel === name));
  const start = source.indexOf(`pub fn ${KERNELS[name][1]}(`);
  if (start < 0) {
    $("code").textContent = "The source file could not be loaded.";
    return;
  }
  const body = source.slice(start, source.indexOf("\n}", start) + 2);
  const parts = body.split(/\b(pub|fn|let|mut|for|in|while|if|else|return)\b|\b(u32|u64|f64|bool)\b/);
  $("code").replaceChildren(...parts.flatMap((part, i) => (!part ? [] : i % 3 ? [make(i % 3 === 1 ? "b" : "em", { textContent: part })] : [part])));
  $("code").scrollTop = 0;
};

// The same packing job in both languages, taking turns so neither gets a warmer start.
const race = async () => {
  $("race").disabled = true;
  $("race-result").textContent = "Timing…";
  await new Promise((resolve) => setTimeout(resolve, 60));
  const radii = Float64Array.from({ length: 320 }, (_, i) => 1 + (i % 7) / 10);
  const begin = Float64Array.from({ length: 640 }, (_, i) => Math.sin(i * 12.9898) * 14);
  const times = { blood: [], script: [] };
  for (let round = 0; round < 24; round += 1) {
    for (const side of round % 2 ? ["blood", "script"] : ["script", "blood"]) {
      const at = Float64Array.from(begin);
      const start = performance.now();
      core[side].pack(radii, at, 60);
      if (round > 5) times[side].push(performance.now() - start);
    }
  }
  const middle = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)].toFixed(1);
  $("race-result").textContent = `Settling 320 cells: Blood ${middle(times.blood)} ms, JavaScript ${middle(times.script)} ms. Typical of 18 runs each.`;
  $("race").disabled = false;
};

const buildCore = async () => {
  const waiting = NAMES.length - core.live.length;
  $("status").textContent = !core.blood
    ? "The compiled Blood core did not load, so everything here is running from its JavaScript copy."
    : waiting
      ? `${core.live.length} of these ${NAMES.length} jobs run in Blood ${core.version}, compiled to WebAssembly. The other ${waiting} have Blood source but are not in the compiled file yet, so a JavaScript copy stands in.`
      : `All ${NAMES.length} jobs run in Blood ${core.version}, compiled to WebAssembly. JavaScript does the drawing.`;
  $("kernels").replaceChildren(...Object.entries(KERNELS).map(([name, [label]]) => {
    const live = core.live.includes(name);
    const button = make("button", { type: "button" }, label, make("small", { className: live ? "live" : "", textContent: live ? "Blood" : "JavaScript" }));
    button.dataset.kernel = name;
    button.addEventListener("click", () => showCode(name));
    return button;
  }));
  $("race").hidden = !core.live.includes("bd_pack");
  try {
    const response = await fetch("blood/bloody/core/root.blood");
    if (response.ok) source = await response.text();
  } catch {
    source = "";
  }
  showCode("bd_drift");
};

const listen = () => {
  chart.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const { x, y, node, link } = hitAt(event);
    const values = amountsFor(state.period);
    chart.classList.toggle("over", node >= 0 || link >= 0);
    $("tip").hidden = node < 0 && link < 0;
    if ($("tip").hidden) return;
    const l = model.links[link];
    $("tip").textContent = node >= 0
      ? `${model.nodes[node].name}: ${formatNumber(through(shape, values, node))}`
      : `${model.nodes[l.from].name} to ${model.nodes[l.to].name}: ${formatNumber(values[link])}`;
    const left = Math.max(0, Math.min(x + 14, chart.clientWidth - $("tip").offsetWidth));
    $("tip").style.transform = `translate(${left}px, ${Math.max(0, y - 40)}px)`;
  });
  chart.addEventListener("pointerleave", () => ($("tip").hidden = true));
  chart.addEventListener("click", (event) => {
    const { node, link } = hitAt(event);
    if (node >= 0) choose(node);
    else if (link >= 0) choose(shape.outof[model.links[link].to].length ? model.links[link].from : model.links[link].to);
    else if (state.picked !== null) choose(state.picked);
  });
  chart.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.key === "Escape" && state.picked !== null) choose(state.picked);
    if (!step) return;
    event.preventDefault();
    const count = model.nodes.length;
    choose(state.picked === null ? (step > 0 ? 0 : count - 1) : (state.picked + step + count) % count);
  });

  const scrub = (event) => {
    const box = $("trend").getBoundingClientRect();
    const period = periodAt(event.clientX - box.left, box.width, model.periods.length);
    state.playing = false;
    if (period !== state.period) goTo(period);
    else drawLinked();
  };
  $("trend").addEventListener("pointerdown", (event) => {
    $("trend").setPointerCapture(event.pointerId);
    scrub(event);
  });
  $("trend").addEventListener("pointermove", (event) => {
    if (event.buttons) scrub(event);
  });
  $("trend").addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    state.playing = false;
    goTo(Math.max(-1, Math.min(model.periods.length - 1, state.period + step)));
  });
  $("heat").addEventListener("click", (event) => {
    if (!event.target.dataset.period) return;
    state.playing = false;
    goTo(Number(event.target.dataset.period));
  });
  $("play").addEventListener("click", () => {
    state.playing = !state.playing;
    state.held = 0;
    if (state.playing) goTo(state.period < 0 || state.period === model.periods.length - 1 ? 0 : state.period);
    else drawLinked();
  });
  $("whole").addEventListener("click", () => {
    state.playing = false;
    goTo(-1);
  });
  $("motion").addEventListener("click", () => {
    state.moving = !state.moving;
    showMotion();
    wake();
  });

  $("sample").addEventListener("change", (event) => {
    const sample = SAMPLES[Number(event.target.value)];
    if (event.target.value !== "" && sample) replace(sample.text, sample.name);
  });
  $("open-data").addEventListener("click", () => $("data").showModal());
  $("data").addEventListener("click", (event) => {
    if (event.target === $("data")) $("data").close();
  });
  let typing = 0;
  $("text").addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(() => {
      if (!load($("text").value)) return;
      if (SAMPLES.some((s) => s.name === $("title").value)) $("title").value = "My data";
      $("sample").value = "";
      remember();
    }, 300);
  });
  $("title").addEventListener("input", remember);
  $("file").addEventListener("change", async (event) => {
    await openFile(event.target.files[0]);
    event.target.value = "";
  });
  $("theme").addEventListener("click", () => {
    state.theme = state.theme === "day" ? "night" : "day";
    applyTheme();
    drawLinked();
    wake();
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
    const buttons = [...$("export").querySelectorAll("[data-export]")].filter((b) => !b.disabled);
    $("export").open = false;
    buttons.forEach((b) => (b.disabled = true));
    try {
      await exportAs(button.dataset.export, shot(), (left) => (label.textContent = `Recording ${left}`));
    } catch (error) {
      $("readout").textContent = `Export did not work. ${error.message}`;
    } finally {
      label.textContent = "Export";
      buttons.forEach((b) => (b.disabled = false));
    }
  });
  $("race").addEventListener("click", race);
};

const showMotion = () => {
  $("motion").textContent = state.moving ? "Pause cells" : "Move cells";
};

const start = async () => {
  applyTheme();
  showMotion();
  $("sample").append(new Option("Samples", ""), ...SAMPLES.map((s, i) => new Option(s.name, i)));
  const video = videoType();
  $("video-kind").textContent = video ? video.extension.toUpperCase() : "Not supported here";
  document.querySelector('[data-export="video"]').disabled = !video;
  [core] = await Promise.all([
    startEngine(),
    Promise.race([
      Promise.all(["800 34px Gabarito", "600 14px Onest", "400 14px Onest"].map((f) => document.fonts.load(f))).catch(() => []),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]),
  ]);
  engine = core.blood ?? core.script;
  dish = settle(engine);

  // The first sample kept its name but gained a flow, so an untouched old copy is refreshed.
  const old = saved.title === SAMPLES[0].name && saved.text?.startsWith("Month,O,A,B,AB");
  const mine = saved.text && !old;
  $("title").value = mine ? saved.title ?? "My data" : SAMPLES[0].name;
  $("text").value = mine ? saved.text : SAMPLES[0].text;
  if (!load($("text").value)) {
    // Shows a sample without saving over the text that could not be read.
    $("title").value = SAMPLES[0].name;
    load(SAMPLES[0].text);
  }
  const known = SAMPLES.findIndex((s) => s.text === $("text").value);
  $("sample").value = known < 0 ? "" : String(known);
  listen();
  buildCore();
  new ResizeObserver(() => {
    drawLinked();
    wake();
  }).observe(document.querySelector("main"));
  new IntersectionObserver(([entry]) => {
    state.visible = entry.isIntersecting;
    wake();
  }).observe($("view"));
};

start();
