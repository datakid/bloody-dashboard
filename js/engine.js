import { twin } from "./twin.js";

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
  return Object.fromEntries(Object.keys(twin).map((name) => [name, (...args) => call(name, args)]));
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
    surface(values, cols, rows, stepX, stepZ) {
      const out = new Float64Array(((cols - 1) * stepX + 1) * ((rows - 1) * stepZ + 1));
      return must(kernel.bd_surface(values, cols, rows, stepX, stepZ, out), out);
    },
    project(points, camera) {
      const out = new Float64Array(points.length);
      return must(kernel.bd_project(points, camera, out), out);
    },
    order(depth) {
      const out = new Uint32Array(depth.length);
      return must(kernel.bd_order(depth, out), out);
    },
    pack(radii, at, rounds, pullX, pullY) {
      return must(kernel.bd_pack(radii, at, rounds, pullX, pullY), at);
    },
  };
};

export const probe = (kernel) => {
  const values = Float64Array.from({ length: 24 }, (_, i) => Math.sin(i * 1.7) * 100 + i / 3);
  const summary = new Float64Array(6);
  kernel.bd_summary(values, summary);
  const surface = new Float64Array(21 * 13);
  kernel.bd_surface(values, 6, 4, 4, 4, surface);
  const camera = Float64Array.of(0.5, 0.8660254, 0.4, 0.9165151, 6, 900, 640, 360);
  const projected = new Float64Array(24);
  kernel.bd_project(values, camera, projected);
  const order = new Uint32Array(24);
  kernel.bd_order(values, order);
  const radii = Float64Array.from({ length: 8 }, (_, i) => 1 + i / 5);
  const at = Float64Array.from({ length: 16 }, (_, i) => Math.cos(i * 2.3));
  kernel.bd_pack(radii, at, 40, 0.985, 0.97);
  return [summary, surface, projected, order, at].map((list) => Array.from(list));
};

export const sameResults = (a, b) =>
  a.length === b.length && a.every((list, i) => list.length === b[i].length && list.every((v, j) => Object.is(v, b[i][j])));

const fallback = (reason) => ({ engine: wrap(twin), live: false, reason });

export const startEngine = async () => {
  try {
    const folder = new URL("../wasm/", import.meta.url);
    const manifest = await (await fetch(new URL("manifest.json", folder))).json();
    if (!manifest.built) return fallback("The Blood core has not been built yet.");
    const bytes = await (await fetch(new URL(manifest.file, folder))).arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const kernel = bindWasm(instance);
    if (!sameResults(probe(kernel), probe(twin))) return fallback("The Blood core disagreed with the JavaScript check.");
    return { engine: wrap(kernel), live: true, version: manifest.blood };
  } catch {
    return fallback("The Blood core could not load.");
  }
};
