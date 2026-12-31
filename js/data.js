export const LIMITS = { rows: 120, series: 8 };

export const SAMPLES = [
  {
    name: "Blood bank, one year",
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
    text: `Ward,Cups
Emergency,184
Surgery,142
Intensive care,126
Maternity,97
Radiology,61
Pharmacy,48
Front desk,39
Records,17`,
  },
  {
    name: "Heart rate on a run",
    text: `Minute,Ana,Theo
0,68,74
3,104,96
6,128,117
9,141,131
12,149,139
15,163,144
18,171,152
21,158,161
24,166,168
27,178,171
30,152,159
33,121,134
36,98,112`,
  },
  {
    name: "Profit and loss",
    text: `Quarter,Studio,Shop
Q1,-24,12
Q2,-9,19
Q3,14,-6
Q4,38,27
Q5,31,-15
Q6,57,34
Q7,-12,41
Q8,72,48`,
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

export const parseData = (input) => {
  const text = input.replace(/^\ufeff/, "").trim();
  if (!text) throw new Error("There is no data there yet.");
  const mark = pickMark(text);
  const decimals = mark === ";" || (mark === "\t" && /\d,\d{1,2}(\s|$)/.test(text));
  const grid = /^[[{]/.test(text) ? fromJson(text) : splitRows(text, mark);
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

