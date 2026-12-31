import assert from "node:assert/strict";
import test from "node:test";
import { twin } from "../js/twin.js";
import { NAMES, agrees } from "../js/engine.js";
import { SAMPLES, modelCsv, parseData, readNumber, shareOut, toCsv, toModel } from "../js/data.js";
import { niceTop } from "../js/charts.js";
import { THEMES, flowSvg, layoutFlow, makeCells, moveCells, partsOf, readShape } from "../js/flow.js";

test("surface keeps the data points and never overshoots", () => {
  const out = new Float64Array(9);
  assert.equal(twin.bd_surface(Float64Array.of(0, 10, 0), 3, 1, 4, 1, out), 1);
  assert.deepEqual([out[0], out[4], out[8]], [0, 10, 0]);
  assert.ok(out.every((v) => v >= 0 && v <= 10));
});

test("order runs from high to low with stable ties", () => {
  const order = new Uint32Array(5);
  twin.bd_order(Float64Array.of(2, 9, 2, 5, 1), order);
  assert.deepEqual([...order], [1, 3, 0, 2, 4]);
});

test("flow stacks two sources into one target", () => {
  const nodes = new Float64Array(12);
  const bands = new Float64Array(6);
  assert.equal(twin.bd_flow(Uint32Array.of(0, 1), Uint32Array.of(2, 2), Uint32Array.of(0, 0, 1), Float64Array.of(30, 10), 100, 20, nodes, bands), 1);
  assert.deepEqual([nodes[0], nodes[1], nodes[4], nodes[8], nodes[9]], [0, 60, 80, 10, 80]);
  assert.deepEqual([bands[2], bands[4], bands[5]], [60, 70, 20]);
});

test("the parity check notices a single changed value", () => {
  for (const name of NAMES) {
    assert.ok(agrees(name, twin, twin));
    const off = { ...twin, [name]: (...args) => {
      const ok = twin[name](...args);
      args.findLast((a) => typeof a !== "number")[0] += 1;
      return ok;
    } };
    assert.ok(!agrees(name, twin, off), name);
  }
});

test("numbers are read the way people write them", () => {
  assert.equal(readNumber("$1,234.50"), 1234.5);
  assert.equal(readNumber("(42)"), -42);
  assert.equal(readNumber("1.234,5", true), 1234.5);
  assert.ok(Number.isNaN(readNumber("n/a")));
});

test("tables survive a round trip", () => {
  const data = parseData('Name,Score\n"Lee, Ann",4\n"The ""Ace""",9');
  assert.deepEqual(data.labels, ["Lee, Ann", 'The "Ace"']);
  assert.deepEqual(parseData(toCsv(data)), data);
  const model = toModel(SAMPLES[0].text);
  assert.deepEqual(toModel(modelCsv(model)), model);
});

test("year columns count as periods", () => {
  assert.deepEqual(toModel("From,To,2024,2025\na,b,1,2").periods, ["2024", "2025"]);
});

test("loops and empty flows are refused", () => {
  assert.throws(() => toModel("a,b,1\nb,a,1"), /loops back/);
  assert.throws(() => toModel("a,b,0"), /Every amount is 0/);
});

test("the blood bank gives out exactly what it takes in", () => {
  const { nodes, links, periods } = toModel(SAMPLES[0].text);
  nodes.forEach((n, i) => {
    if (n.stage !== 1) return;
    periods.forEach((_, p) => {
      const sum = (side) => links.reduce((t, l) => t + (l[side] === i ? l.values[p] : 0), 0);
      assert.equal(sum("to"), sum("from"));
    });
  });
});

test("shares always add up", () => {
  assert.equal(shareOut(100, [1, 1, 1]).reduce((a, b) => a + b), 100);
  assert.ok(niceTop(987) >= 987);
});

const engine = {
  flow(source, target, stage, amount, height, gap) {
    const nodes = new Float64Array(stage.length * 4);
    const bands = new Float64Array(source.length * 3);
    twin.bd_flow(source, target, stage, amount, height, gap, nodes, bands);
    return { nodes, bands };
  },
  drift: (...args) => twin.bd_drift(...args),
};

for (const [name, text] of [...SAMPLES.map((s) => [s.name, s.text]), ["one link", "a,b,1"], ["one value", "a,1"]]) {
  test(`${name} lays out without a broken number`, () => {
    const model = toModel(text);
    const shape = readShape(model);
    const actual = model.links.map((l) => l.values.reduce((a, b) => a + b, 0));
    const total = shape.starts.flatMap((i) => shape.outof[i]).reduce((t, k) => t + actual[k], 0);
    const shown = Float64Array.from(actual, (v) => v / total);
    assert.ok(partsOf(model, shape, null).length > 0);
    for (const width of [340, 1100]) {
      const scene = layoutFlow({ engine, model, shape, shown, actual, theme: THEMES.day, width, height: 460, measure: (t) => t.length * 8, active: null });
      const cells = makeCells(50, shown);
      moveCells(engine, cells, shown, scene.lanes, 16);
      assert.ok(scene.boxes.every((b) => b.y >= -0.01 && b.y + b.h <= 461.6));
      assert.doesNotMatch(flowSvg(scene, THEMES.day, cells, "Test", 0, 0, width, 460), /NaN|Infinity|undefined/);
    }
  });
}
