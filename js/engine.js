import { twin } from "./twin.js";

export const NAMES = Object.keys(twin);

// Calls the compiled core. Kernels the binary does not export are left out.
export const bindWasm = ({ exports }) => {
  exports.__wasm_call_ctors?.();
  const call = (name, args) => {
    const held = [];
    try {
      const raw = args.flatMap((arg) => {
        if (typeof arg === "number") return [arg];
        const size = Math.max(arg.byteLength, 8);
        const at = exports.blood_alloc(size, 16) >>> 0;
        if (!at) throw new Error("The Blood core ran out of memory.");
        held.push({ at, size, arg });
        return [at, arg.length];
      });
      for (const { at, arg } of held) new arg.constructor(exports.memory.buffer, at, arg.length).set(arg);
      const ok = exports[name](...raw);
      for (const { at, arg } of held) arg.set(new arg.constructor(exports.memory.buffer, at, arg.length));
      return ok;
    } finally {
      for (const { at, size } of held) exports.blood_free(at, size);
    }
  };
  return Object.fromEntries(
    NAMES.filter((name) => typeof exports[name] === "function").map((name) => [name, (...args) => call(name, args)]),
  );
};

const wrap = (kernel) => {
  const must = (ok, out) => {
    if (ok !== 1) throw new Error("The chart core rejected its input.");
    return out;
  };
  return {
    summary(values) {
      const out = new Float64Array(6);
      const [min, max, sum, mean, minAt, maxAt] = must(kernel.bd_summary(values, out), out);
      return { min, max, sum, mean, minAt, maxAt };
    },
    smooth(values, steps) {
      const out = new Float64Array((values.length - 1) * steps + 1);
      return must(kernel.bd_surface(values, values.length, 1, steps, 1, out), out);
    },
    rank(values) {
      const out = new Uint32Array(values.length);
      return must(kernel.bd_order(values, out), out);
    },
    pack(radii, at, rounds) {
      return must(kernel.bd_pack(radii, at, rounds, 1, 1), at);
    },
    flow(source, target, stage, amount, height, gap) {
      const nodes = new Float64Array(stage.length * 4);
      const bands = new Float64Array(source.length * 3);
      return must(kernel.bd_flow(source, target, stage, amount, height, gap, nodes, bands), { nodes, bands });
    },
    drift(ride, riding, bands, at) {
      return must(kernel.bd_drift(ride, riding, bands, at), at);
    },
  };
};

const wave = (length, step) => Float64Array.from({ length }, (_, i) => Math.sin(i * step) * 100 + i / 3);

const PROBES = {
  bd_summary(run) {
    const out = new Float64Array(6);
    return [run(wave(24, 1.7), out), out];
  },
  bd_surface(run) {
    const grid = new Float64Array(21 * 13);
    const line = new Float64Array(93);
    return [run(wave(24, 1.7), 6, 4, 4, 4, grid), grid, run(wave(24, 0.9), 24, 1, 4, 1, line), line];
  },
  bd_flow(run) {
    const nodes = new Float64Array(24);
    const bands = new Float64Array(15);
    const ok = run(Uint32Array.of(0, 0, 1, 2, 3), Uint32Array.of(2, 3, 3, 4, 5), Uint32Array.of(0, 0, 1, 1, 2, 2), Float64Array.of(3.1, 2.7, 9.4, 3.3, 11.9), 417, 23, nodes, bands);
    return [ok, nodes, bands];
  },
  bd_drift(run) {
    const at = new Float64Array(6);
    return [run(Float64Array.of(0.1, 0.2, 0.55, 0.9, 1, 0), Uint32Array.of(0, 1, 1), Float64Array.of(3, 7, 210, 93, 14, 210, 5, 460, 1, 31), at), at];
  },
  bd_order(run) {
    const out = new Uint32Array(24);
    return [run(wave(24, 1.7), out), out];
  },
  bd_pack(run) {
    const at = Float64Array.from({ length: 16 }, (_, i) => Math.cos(i * 2.3));
    return [run(Float64Array.from({ length: 8 }, (_, i) => 1 + i / 5), at, 40, 0.985, 0.97), at];
  },
};

export const agrees = (name, a, b) => {
  const [x, y] = [a, b].map((kernel) => PROBES[name](kernel[name]).flatMap((v) => (typeof v === "number" ? [v] : [...v])));
  return x.length === y.length && x.every((v, i) => Object.is(v, y[i]));
};

export const startEngine = async () => {
  const script = wrap(twin);
  try {
    const folder = new URL("../wasm/", import.meta.url);
    const manifest = await (await fetch(new URL("manifest.json", folder))).json();
    const bytes = await (await fetch(new URL(manifest.file, folder))).arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const kernel = bindWasm(instance);
    const live = NAMES.filter((name) => kernel[name] && agrees(name, kernel, twin));
    const mixed = { ...twin, ...Object.fromEntries(live.map((name) => [name, kernel[name]])) };
    return { script, blood: live.length ? wrap(mixed) : null, live, version: manifest.blood };
  } catch {
    return { script, blood: null, live: [], version: "" };
  }
};
