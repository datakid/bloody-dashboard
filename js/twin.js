const cubic = (a, b, c, d, t) => {
  const k3 = 3 * (b - c) + (d - a);
  const k2 = 2 * a - 5 * b + 4 * c - d;
  const k1 = c - a;
  return b + 0.5 * t * (k1 + t * (k2 + t * k3));
};

const smaller = (a, b) => (b < a ? b : a);
const larger = (a, b) => (b > a ? b : a);
const previous = (i) => (i === 0 ? 0 : i - 1);
const capped = (i, last) => (i > last ? last : i);

const sampleRow = (values, start, last, x, t) =>
  cubic(
    values[start + previous(x)],
    values[start + x],
    values[start + capped(x + 1, last)],
    values[start + capped(x + 2, last)],
    t,
  );

const drawsFirst = (depth, a, b) => (depth[a] === depth[b] ? a < b : depth[a] > depth[b]);

const sift = (depth, order, start, end) => {
  let root = start;
  while (root * 2 + 1 < end) {
    let child = root * 2 + 1;
    if (child + 1 < end && drawsFirst(depth, order[child], order[child + 1])) child += 1;
    const above = order[root];
    const below = order[child];
    if (!drawsFirst(depth, above, below)) return;
    order[root] = below;
    order[child] = above;
    root = child;
  }
};

export const twin = {
  bd_summary(values, out) {
    const n = values.length;
    if (n === 0 || out.length < 6) return 0;
    let low = values[0];
    let high = values[0];
    let sum = 0;
    let lowAt = 0;
    let highAt = 0;
    for (let i = 0; i < n; i += 1) {
      const x = values[i];
      sum += x;
      if (x < low) {
        low = x;
        lowAt = i;
      }
      if (x > high) {
        high = x;
        highAt = i;
      }
    }
    out[0] = low;
    out[1] = high;
    out[2] = sum;
    out[3] = sum / n;
    out[4] = lowAt;
    out[5] = highAt;
    return 1;
  },

  bd_surface(values, cols, rows, stepX, stepZ, out) {
    if (!cols || !rows || !stepX || !stepZ || values.length !== cols * rows) return 0;
    const wide = (cols - 1) * stepX + 1;
    const deep = (rows - 1) * stepZ + 1;
    if (out.length !== wide * deep) return 0;
    const lastX = cols - 1;
    const lastZ = rows - 1;
    for (let j = 0; j < deep; j += 1) {
      const z = Math.floor(j / stepZ);
      const tz = (j - z * stepZ) / stepZ;
      const z0 = previous(z) * cols;
      const z1 = z * cols;
      const z2 = capped(z + 1, lastZ) * cols;
      const z3 = capped(z + 2, lastZ) * cols;
      for (let i = 0; i < wide; i += 1) {
        const x = Math.floor(i / stepX);
        const tx = (i - x * stepX) / stepX;
        const h = cubic(
          sampleRow(values, z0, lastX, x, tx),
          sampleRow(values, z1, lastX, x, tx),
          sampleRow(values, z2, lastX, x, tx),
          sampleRow(values, z3, lastX, x, tx),
          tz,
        );
        const right = capped(x + 1, lastX);
        const a = values[z1 + x];
        const b = values[z1 + right];
        const c = values[z2 + x];
        const d = values[z2 + right];
        const floor = smaller(smaller(a, b), smaller(c, d));
        const ceiling = larger(larger(a, b), larger(c, d));
        out[j * wide + i] = smaller(larger(h, floor), ceiling);
      }
    }
    return 1;
  },

  bd_flow(source, target, stage, amount, height, gap, nodes, bands) {
    const links = source.length;
    const count = stage.length;
    if (!links || !count || target.length !== links || amount.length !== links) return 0;
    if (nodes.length !== count * 4 || bands.length !== links * 3) return 0;
    nodes.fill(0);
    for (let i = 0; i < links; i += 1) {
      if (source[i] >= count || target[i] >= count) return 0;
      nodes[source[i] * 4 + 2] += amount[i];
      nodes[target[i] * 4 + 3] += amount[i];
    }
    let stages = 0;
    for (let i = 0; i < count; i += 1) {
      nodes[i * 4 + 1] = larger(nodes[i * 4 + 2], nodes[i * 4 + 3]);
      if (stage[i] + 1 > stages) stages = stage[i] + 1;
    }
    let scale = 0;
    let found = false;
    for (let s = 0; s < stages; s += 1) {
      let total = 0;
      let seen = 0;
      for (let i = 0; i < count; i += 1) {
        if (stage[i] !== s) continue;
        total += nodes[i * 4 + 1];
        seen += 1;
      }
      if (total > 0) {
        const fit = (height - gap * (seen - 1)) / total;
        if (!found || fit < scale) scale = fit;
        found = true;
      }
    }
    scale = larger(scale, 0);
    for (let s = 0; s < stages; s += 1) {
      let used = 0 - gap;
      for (let i = 0; i < count; i += 1) if (stage[i] === s) used = used + nodes[i * 4 + 1] * scale + gap;
      let y = (height - used) * 0.5;
      for (let i = 0; i < count; i += 1) {
        if (stage[i] !== s) continue;
        const tall = nodes[i * 4 + 1] * scale;
        nodes[i * 4] = y;
        nodes[i * 4 + 1] = tall;
        nodes[i * 4 + 2] = y;
        nodes[i * 4 + 3] = y;
        y = y + tall + gap;
      }
    }
    for (let i = 0; i < links; i += 1) {
      const a = source[i] * 4 + 2;
      const b = target[i] * 4 + 3;
      const thick = amount[i] * scale;
      bands[i * 3] = nodes[a];
      bands[i * 3 + 1] = nodes[b];
      bands[i * 3 + 2] = thick;
      nodes[a] += thick;
      nodes[b] += thick;
    }
    return 1;
  },

  bd_drift(ride, riding, bands, at) {
    const n = riding.length;
    if (ride.length !== n * 2 || at.length !== n * 2) return 0;
    for (let i = 0; i < n; i += 1) {
      const k = riding[i] * 5;
      if (k + 5 > bands.length) return 0;
      const t = ride[i * 2];
      const bend = t * t * (3 - 2 * t);
      at[i * 2] = bands[k] + (bands[k + 2] - bands[k]) * t;
      at[i * 2 + 1] = bands[k + 1] + (bands[k + 3] - bands[k + 1]) * bend + ride[i * 2 + 1] * bands[k + 4];
    }
    return 1;
  },

  bd_order(depth, order) {
    const n = depth.length;
    if (order.length !== n) return 0;
    for (let i = 0; i < n; i += 1) order[i] = i;
    for (let start = Math.floor(n / 2) - 1; start >= 0; start -= 1) sift(depth, order, start, n);
    for (let end = n - 1; end > 0; end -= 1) {
      const first = order[0];
      order[0] = order[end];
      order[end] = first;
      sift(depth, order, 0, end);
    }
    return 1;
  },

  bd_pack(radii, at, rounds, pullX, pullY) {
    const n = radii.length;
    if (at.length !== n * 2) return 0;
    const settle = Math.floor((rounds * 3) / 4);
    for (let round = 0; round < rounds; round += 1) {
      if (round < settle) {
        for (let i = 0; i < n; i += 1) {
          at[i * 2] *= pullX;
          at[i * 2 + 1] *= pullY;
        }
      }
      for (let i = 0; i < n; i += 1) {
        for (let j = i + 1; j < n; j += 1) {
          const dx = at[j * 2] - at[i * 2];
          const dy = at[j * 2 + 1] - at[i * 2 + 1];
          const reach = radii[i] + radii[j];
          const square = dx * dx + dy * dy;
          if (square >= reach * reach) continue;
          if (square > 0.000000000001) {
            const gap = Math.sqrt(square);
            const push = ((reach - gap) / gap) * 0.5;
            at[i * 2] -= dx * push;
            at[i * 2 + 1] -= dy * push;
            at[j * 2] += dx * push;
            at[j * 2 + 1] += dy * push;
          } else {
            at[j * 2] += reach * 0.5;
          }
        }
      }
    }
    return 1;
  },
};

