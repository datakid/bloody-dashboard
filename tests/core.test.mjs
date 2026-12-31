import assert from "node:assert/strict";
import test from "node:test";
import { twin } from "../js/twin.js";
import { probe, sameResults } from "../js/engine.js";
import { SAMPLES, parseData, readNumber, toCsv } from "../js/data.js";
import { CHARTS, niceScale } from "../js/charts.js";
import { Scene, THEMES, toSvg } from "../js/paint.js";

test("surface keeps the data points and never overshoots", () => {
  const out = new Float64Array(9);
  assert.equal(twin.bd_surface(Float64Array.of(0, 10, 0), 3, 1, 4, 1, out), 1);
  assert.deepEqual([out[0], out[4], out[8]], [0, 10, 0]);
  assert.ok(out.every((v) => v >= 0 && v <= 10));
});

test("faces are ordered far to near with stable ties", () => {
  const order = new Uint32Array(5);
  twin.bd_order(Float64Array.of(2, 9, 2, 5, 1), order);
  assert.deepEqual([...order], [1, 3, 0, 2, 4]);
});

test("the parity check notices a single changed value", () => {
  const a = probe(twin);
  const b = structuredClone(a);
  assert.ok(sameResults(a, b));
  b[2][3] += 1e-9;
  assert.ok(!sameResults(a, b));
});

test("numbers are read the way people write them", () => {
  assert.equal(readNumber("$1,234.50"), 1234.5);
  assert.equal(readNumber("(42)"), -42);
  assert.equal(readNumber("1.234,5", true), 1234.5);
  assert.ok(Number.isNaN(readNumber("n/a")));
});

test("CSV survives a round trip with quotes and commas", () => {
  const data = parseData('Name,Score\n"Lee, Ann",4\n"The ""Ace""",9');
  assert.deepEqual(data.labels, ["Lee, Ann", 'The "Ace"']);
  assert.deepEqual(parseData(toCsv(data)), data);
});

test("tabs, semicolons, JSON and bare numbers all load", () => {
  assert.deepEqual(parseData("a\t1\nb\t2").series[0].values, [1, 2]);
  assert.deepEqual(parseData("x;y\na;1,5\nb;2,5").series[0].values, [1.5, 2.5]);
  assert.deepEqual(parseData('[{"city":"Oslo","rain":7},{"city":"Rome","rain":3}]').labels, ["Oslo", "Rome"]);
  assert.deepEqual(parseData("3\n5\n8").series[0].values, [3, 5, 8]);
  assert.throws(() => parseData("only words"), /No numbers/);
});

test("axis scales always contain the data", () => {
  for (const [lo, hi] of [[0, 0], [-24, 72], [0.0002, 0.0009], [3, 987654]]) {
    const scale = niceScale(lo, hi);
    assert.ok(scale.lo <= lo && scale.hi >= hi);
    assert.ok(scale.ticks.length >= 2);
  }
});

const engine = {
  summary: (v) => ({ min: Math.min(...v), max: Math.max(...v) }),
  surface: (v, c, r, x, z) => {
    const out = new Float64Array(((c - 1) * x + 1) * ((r - 1) * z + 1));
    twin.bd_surface(v, c, r, x, z, out);
    return out;
  },
  project: (p, c) => {
    const out = new Float64Array(p.length);
    twin.bd_project(p, c, out);
    return out;
  },
  order: (d) => {
    const out = new Uint32Array(d.length);
    twin.bd_order(d, out);
    return out;
  },
  pack: (...args) => twin.bd_pack(...args),
};

const inputs = [...SAMPLES.map((s) => s.text), "a,1", "a,0\nb,0", "a,-5\nb,-9"];

for (const chart of CHARTS) {
  test(`${chart.name} draws every data shape without a broken number`, () => {
    for (const text of inputs) {
      const data = parseData(text);
      if (chart.blocked(data)) continue;
      for (const intro of [0, 0.4, 1]) {
        const scene = new Scene(900, 520);
        chart.draw(scene, {
          engine, data, intro, blend: 1, theme: THEMES.day, camera: { yaw: 0.58, pitch: 0.46 },
          sel: { row: 0, series: 0 }, was: { row: 0, series: 0 }, frame: { x: 8, y: 16, w: 884, h: 490 },
          heat: (r, s) => Number(r === 0 && s === 0), warmth: (s) => Number(s === 0),
        });
        assert.ok(scene.ops.length > 0);
        assert.doesNotMatch(toSvg(scene, THEMES.day.ground, "Test"), /NaN|Infinity|undefined/);
      }
    }
  });
}

