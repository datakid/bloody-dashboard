export const LIMITS = { rows: 120, series: 8, links: 120, periods: 60 };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Shares a whole number out so that the parts always add back up to it.
export const shareOut = (total, weights) => {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (total * w) / sum);
  const parts = exact.map(Math.floor);
  const left = total - parts.reduce((a, b) => a + b, 0);
  exact
    .map((v, i) => [v - parts[i], i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, left)
    .forEach(([, i]) => (parts[i] += 1));
  return parts;
};

// Invented numbers for a made-up blood bank.
const bloodBank = () => {
  const given = {
    "Type O": [412, 388, 455, 471, 520, 634, 486, 437, 508, 561, 598, 449],
    "Type A": [356, 331, 402, 418, 447, 521, 398, 362, 441, 476, 502, 371],
    "Type B": [142, 128, 163, 171, 188, 214, 166, 149, 182, 203, 219, 157],
    "Type AB": [61, 54, 72, 69, 83, 97, 74, 66, 80, 91, 102, 70],
  };
  const parts = ["Red cells", "Plasma", "Platelets"];
  const places = ["Surgery", "Emergency", "Intensive care", "Cancer care", "Maternity", "Expired"];
  const needs = [[34, 27, 14, 13, 9, 3], [26, 30, 28, 5, 6, 5], [17, 7, 14, 48, 0, 14]];
  const made = Object.values(given).map((months) => months.map((n) => shareOut(n, [56, 29, 15])));
  const rows = [];
  Object.keys(given).forEach((type, t) => parts.forEach((part, p) => rows.push([type, part, ...made[t].map((m) => m[p])])));
  const used = parts.map((_, p) =>
    MONTHS.map((_, m) => {
      const summer = 1 + 0.38 * Math.sin(((m - 3) / 12) * Math.PI * 2);
      const winter = 2 - summer;
      const season = [winter, summer, 1, 1, 1, summer];
      return shareOut(made.reduce((sum, type) => sum + type[m][p], 0), needs[p].map((n, i) => n * season[i]));
    }),
  );
  parts.forEach((part, p) => places.forEach((place, i) => {
    const row = used[p].map((month) => month[i]);
    if (row.some(Boolean)) rows.push([part, place, ...row]);
  }));
  return [["From", "To", ...MONTHS], ...rows].map((r) => r.join(",")).join("\n");
};

export const SAMPLES = [
  { name: "Blood bank, one year", text: bloodBank() },
  {
    name: "Where a paycheck goes",
    text: `From,To,Amount
Salary,Take-home,3180
Salary,Tax,920
Side work,Take-home,420
Take-home,Home,1450
Take-home,Living,1190
Take-home,Savings,960
Home,Rent,1180
Home,Power and water,170
Home,Internet,100
Living,Groceries,520
Living,Transport,240
Living,Eating out,260
Living,Everything else,170`,
  },
  {
    name: "Donations by month",
    text: `Month,O,A,B,AB
Jan,412,356,142,61
Feb,388,331,128,54
Mar,455,402,163,72
Apr,471,418,171,69
May,520,447,188,83
Jun,634,521,214,97
Jul,486,398,166,74
Aug,437,362,149,66
Sep,508,441,182,80
Oct,561,476,203,91
Nov,598,502,219,102
Dec,449,371,157,70`,
  },
  {
    name: "Night shift coffee",
    text: `Ward,Espresso,Filter,Decaf
Emergency,104,71,9
Surgery,82,49,11
Intensive care,61,58,7
Maternity,28,41,28
Radiology,25,30,6
Pharmacy,14,26,8
Front desk,9,24,6`,
  },
];

const splitRows = (text, mark) => {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (c === mark) {
      row.push(cell.trim());
      cell = "";
    } else if (c === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some((v) => v !== ""));
};

const pickMark = (text) => {
  const line = text.split("\n").find((l) => l.trim()) ?? "";
  const bare = line.replace(/"[^"]*"/g, "");
  return ["\t", ";", ","].reduce((best, m) => (bare.split(m).length > bare.split(best).length ? m : best), "\t");
};

export const readNumber = (raw, commaDecimals = false) => {
  let s = String(raw ?? "").trim();
  if (!s) return NaN;
  const negative = /^\(.*\)$/.test(s);
  s = s.replace(/[()\s\u00a0$€£¥%]/g, "").replace("−", "-");
  if (commaDecimals && s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return NaN;
  return negative ? -Number(s) : Number(s);
};

const fromJson = (text) => {
  const parsed = JSON.parse(text);
  const list = Array.isArray(parsed) ? parsed : Object.entries(parsed).map(([label, value]) => ({ label, value }));
  if (!list.length) throw new Error("That JSON list is empty.");
  if (Array.isArray(list[0])) return list.map((r) => r.map((v) => String(v ?? "")));
  if (typeof list[0] !== "object" || list[0] === null) return list.map((v) => [String(v ?? "")]);
  const keys = [...new Set(list.flatMap((r) => Object.keys(r ?? {})))];
  return [keys, ...list.map((r) => keys.map((k) => String(r?.[k] ?? "")))];
};

const readGrid = (input) => {
  const text = input.replace(/^\ufeff/, "").trim();
  if (!text) throw new Error("There is no data there yet.");
  const mark = pickMark(text);
  const decimals = mark === ";" || (mark === "\t" && /\d,\d{1,2}(\s|$)/.test(text));
  return { decimals, grid: /^[[{]/.test(text) ? fromJson(text) : splitRows(text, mark) };
};

export const parseData = (input) => {
  const { grid, decimals } = readGrid(input);
  const width = Math.max(...grid.map((r) => r.length));
  const number = (v) => readNumber(v, decimals);
  const isWord = (v) => Boolean(v) && Number.isNaN(number(v));
  const headed = grid.length > 1 && grid[0].slice(width > 1 ? 1 : 0).some(isWord);
  const head = headed ? grid[0] : [];
  const body = headed ? grid.slice(1) : grid;
  const first = body.map((r) => r[0] ?? "");
  const climbs = first.length > 2 && first.every((v, i) => !i || number(v) > number(first[i - 1]));
  const labelled = width > 1 && (first.some(isWord) || (climbs && (headed || width > 2)));
  const columns = [];
  for (let c = labelled ? 1 : 0; c < width; c += 1) {
    if (body.some((r) => !Number.isNaN(number(r[c])))) columns.push(c);
  }
  if (!columns.length) throw new Error("No numbers found. Add at least one column of numbers.");
  const rows = body.slice(0, LIMITS.rows);
  const kept = columns.slice(0, LIMITS.series);
  let blanks = 0;
  const series = kept.map((c, i) => ({
    name: head[c] || (columns.length === 1 ? "Value" : `Series ${i + 1}`),
    values: rows.map((r) => {
      const v = number(r[c]);
      if (Number.isFinite(v)) return v;
      blanks += 1;
      return 0;
    }),
  }));
  const notes = [];
  if (body.length > rows.length) notes.push(`Showing the first ${rows.length} of ${body.length} rows.`);
  if (columns.length > kept.length) notes.push(`Showing the first ${kept.length} of ${columns.length} number columns.`);
  if (blanks) notes.push(`${blanks} blank or unreadable ${blanks === 1 ? "cell counts" : "cells count"} as 0.`);
  return {
    corner: (labelled && head[0]) || "Label",
    labels: rows.map((r, i) => (labelled && r[0]) || String(i + 1)),
    series,
    notes,
  };
};

const isTime = (labels) =>
  labels.length > 2 &&
  (labels.every((v) => /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun|q[1-4]|week|day|h[12])[a-z]*[\s.\-/']*\d*$/i.test(v) || /^\d{1,4}([-/.:]\d{1,4})+$/.test(v)) ||
    labels.every((v, i) => /^\d+$/.test(v) && (!i || Number(v) > Number(labels[i - 1]))));

const assignStages = (nodes, links) => {
  nodes.forEach((n) => (n.stage = 0));
  for (let pass = 0; pass <= nodes.length; pass += 1) {
    let changed = false;
    for (const { from, to } of links) {
      if (nodes[to].stage > nodes[from].stage) continue;
      nodes[to].stage = nodes[from].stage + 1;
      changed = true;
    }
    if (!changed) return;
  }
  throw new Error("This flow loops back on itself. Remove the link that points backwards.");
};

// Every table becomes nodes, links between them, and one or more periods.
export const toModel = (input) => {
  const { grid, decimals } = readGrid(input);
  const number = (v) => readNumber(v, decimals);
  const isWord = (v) => Boolean(v) && Number.isNaN(number(v));
  const nodes = [];
  const found = new Map();
  const node = (name, side = "") => {
    const key = `${side}|${name}`;
    if (!found.has(key)) found.set(key, nodes.push({ name }) - 1);
    return found.get(key);
  };
  const links = [];
  let periods = ["Total"];
  let notes = [];
  let negative = 0;
  const clean = (v) => {
    if (v < 0) negative += 1;
    return Number.isFinite(v) && v > 0 ? v : 0;
  };
  // "From, To, 2024, 2025" is a heading even though it holds numbers.
  const headed = grid.length > 1 && (/^(from|source)$/i.test(grid[0][0] ?? "") || !grid[0].slice(2).some((v) => !Number.isNaN(number(v))));
  const body = headed ? grid.slice(1) : grid;
  const listed = body.every((r) => isWord(r[0]) && isWord(r[1])) && body.some((r) => r.slice(2).some((v) => !Number.isNaN(number(v))));

  if (listed) {
    const width = Math.max(...body.map((r) => r.length));
    const columns = [];
    for (let c = 2; c < width; c += 1) if (body.some((r) => !Number.isNaN(number(r[c])))) columns.push(c);
    const kept = columns.slice(0, LIMITS.periods);
    if (kept.length < columns.length) notes.push(`Showing the first ${kept.length} of ${columns.length} number columns.`);
    if (body.length > LIMITS.links) notes.push(`Showing the first ${LIMITS.links} of ${body.length} links.`);
    if (kept.length > 1) periods = kept.map((c, i) => (headed && grid[0][c]) || String(i + 1));
    for (const row of body.slice(0, LIMITS.links)) {
      const from = node(row[0]);
      const to = node(row[1]);
      const values = kept.map((c) => clean(number(row[c])));
      const same = links.find((l) => l.from === from && l.to === to);
      if (same) same.values = same.values.map((v, i) => v + values[i]);
      else links.push({ from, to, values });
    }
  } else {
    const table = parseData(input);
    notes = table.notes;
    if (isTime(table.labels) && table.labels.length <= LIMITS.periods) {
      periods = table.labels;
      const total = node("Total", "to");
      table.series.forEach((s) => links.push({ from: node(s.name), to: total, values: s.values.map(clean) }));
    } else {
      table.series.forEach((s) => table.labels.forEach((label, r) => links.push({ from: node(s.name), to: node(label, "to"), values: [clean(s.values[r])] })));
    }
  }
  if (negative) notes.push(`A flow cannot be negative, so ${negative} ${negative === 1 ? "value counts" : "values count"} as 0.`);
  if (!links.some((l) => l.values.some(Boolean))) throw new Error("Every amount is 0, so there is nothing to show yet.");
  assignStages(nodes, links);
  return { nodes, links, periods, notes };
};

export const modelCsv = ({ nodes, links, periods }) =>
  [["From", "To", ...(periods.length > 1 ? periods : ["Amount"])], ...links.map((l) => [nodes[l.from].name, nodes[l.to].name, ...l.values])]
    .map((row) => row.map(quote).join(","))
    .join("\n");

const quote = (v) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCsv = (data) =>
  [
    [data.corner, ...data.series.map((s) => s.name)],
    ...data.labels.map((label, r) => [label, ...data.series.map((s) => s.values[r])]),
  ]
    .map((row) => row.map(quote).join(","))
    .join("\n");

export const formatNumber = (v) => {
  const size = Math.abs(v);
  if (size >= 1e15 || (size > 0 && size < 0.001)) return v.toExponential(2);
  if (size >= 1e6) return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 }).format(v);
  return new Intl.NumberFormat("en", { maximumFractionDigits: size >= 100 ? 1 : size >= 1 ? 2 : 3 }).format(v);
};

