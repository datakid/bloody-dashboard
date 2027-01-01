// Turns pasted text into rows. No drawing here.
const Data = (() => {
  const MAX = 8;
  const SAMPLES = {
    "Blood stock": "O,5919\nA,5025\nB,2082\nAB,919",
    "Ramen shop": "Bowl,Spring,Summer,Autumn,Winter\nTonkotsu,420,260,510,780\nShoyu,380,340,400,450\nMiso,210,150,390,640\nCold soba,160,690,180,60\nGyoza,300,320,310,350",
    "Paycheck": "Rent,1400\nFood,620\nTransport,260\nSavings,500\nFun,340",
    "Coffee": "Emergency,184\nSurgery,142\nMaternity,97\nRadiology,61\nRecords,17",
  };
  const LINE = /^\s*(.+?)(?:\t|;|,|:|\s)\s*[$€£]?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*%?\s*$/;
  const num = (c = "") => /^\s*[$€£]?\s*(\d{1,3}(,\d{3})+|\d+)(\.\d+)?\s*%?\s*$/.test(c) ? +c.replace(/[^\d.]/g, "") : NaN;

  const read = (text) => {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const split = text.includes("\t") ? /\t/ : text.includes(";") ? /;/ : /,(?=(?:[^"]*"[^"]*")*[^"]*$)/;
    const cells = (l) => l.split(split).map((c) => c.replace(/"/g, "").trim());
    const first = cells(lines[0] || ""), rest = first.slice(1);
    const multi = lines.length > 1 && first.length > 2 &&
      (rest.every((c) => isNaN(num(c))) || rest.every((c) => /^(19|20)\d\d$/.test(c)));
    const heads = multi ? rest : [];
    const rows = multi
      ? lines.slice(1).map(cells).map((c) => ({ name: c[0], values: heads.map((_, i) => num(c[i + 1]) || 0) }))
      : lines.map((l) => l.replace(/"/g, "").match(LINE)).filter(Boolean)
        .map((m) => ({ name: m[1].replace(/[,;:\s]+$/, ""), values: [+m[2].replace(/,/g, "")] }));
    return { heads, rows, unsure: !multi && lines.some((l) => cells(l).length > 2) };
  };

  // Beyond eight rows, the smallest become "Other".
  const group = (list) => {
    if (list.length <= MAX) return list;
    const keep = new Set([...list].sort((a, b) => b.value - a.value).slice(0, MAX - 1));
    return [...list.filter((r) => keep.has(r)),
      { name: "Other", value: list.reduce((a, r) => a + (keep.has(r) ? 0 : r.value), 0) }];
  };

  // Whole units out of 100 that always add up to 100 (largest remainder).
  const hundred = (shares) => {
    const raw = shares.map((s) => s * 100), out = raw.map(Math.floor);
    const order = raw.map((_, i) => i).sort((a, b) => (raw[b] - out[b]) - (raw[a] - out[a]));
    for (let left = 100 - out.reduce((a, b) => a + b, 0), i = 0; left > 0; left--, i++) out[order[i % order.length]]++;
    return out;
  };

  const ticks = (max) => {
    const rough = max / 4, p = 10 ** Math.floor(Math.log10(rough)), m = rough / p;
    const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p, out = [];
    for (let i = 0; i * step <= max * 1.0001; i++) out.push(i * step);
    return out;
  };

  return { MAX, SAMPLES, read, group, hundred, ticks };
})();
