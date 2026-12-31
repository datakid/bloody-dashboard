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

  bd_project(points, camera, out) {
    const n = points.length;
    if (n % 3 !== 0 || camera.length !== 8 || out.length !== n) return 0;
    const [sinYaw, cosYaw, sinPitch, cosPitch, distance, focal, originX, originY] = camera;
    for (let i = 0; i < n; i += 3) {
      const x = points[i];
      const y = points[i + 1];
      const z = points[i + 2];
      const turnedX = x * cosYaw + z * sinYaw;
      const turnedZ = z * cosYaw - x * sinYaw;
      const up = y * cosPitch + turnedZ * sinPitch;
      const depth = larger(turnedZ * cosPitch - y * sinPitch + distance, 0.05);
      const scale = focal / depth;
      out[i] = originX + turnedX * scale;
      out[i + 1] = originY - up * scale;
      out[i + 2] = depth;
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

