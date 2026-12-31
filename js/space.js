import { css, shade } from "./paint.js";

const DISTANCE = 6;

export class Space {
  constructor(c, lift = 0) {
    const { x, y, w, h } = c.frame;
    const { yaw, pitch } = c.camera;
    this.c = c;
    this.sin = Math.sin(yaw);
    this.cos = Math.cos(yaw);
    this.focal = DISTANCE * Math.min(w / (c.mini ? 3.1 : 3.7), h / (c.mini ? 2 : 2.8));
    this.camera = Float64Array.of(
      this.sin, this.cos, Math.sin(pitch), Math.cos(pitch), DISTANCE, this.focal, x + w / 2, y + h * (0.5 + lift),
    );
    this.points = [];
    this.items = [];
    this.under = [];
    this.over = [];
    this.nearX = this.sin >= 0 ? 1 : -1;
    this.nearZ = this.cos >= 0 ? -1 : 1;
    this.light = [-0.55 * this.cos + 0.5 * this.sin, 0.68, -0.55 * this.sin - 0.5 * this.cos];
  }

  at(x, y, z) {
    this.points.push(x, y, z);
    return this.points.length / 3 - 1;
  }

  lit(color, nx, ny, nz) {
    const k = nx * this.light[0] + ny * this.light[1] + nz * this.light[2];
    return css(shade(color, k > 0 ? k * 0.32 : k * 0.55));
  }

  face(ids, fill, options = {}) {
    this.items.push({ ids, fill, ...options });
  }

  ball(id, radius, color, options = {}) {
    this.items.push({ ball: true, ids: [id], radius, color, ...options });
  }

  prism(x, z, radius, y0, y1, sides, color, hit) {
    const key = this.at(x, 0, z);
    const turn = (Math.PI * 2) / sides;
    const start = -Math.PI / 2 - turn / 2;
    const reach = sides === 4 ? radius * 1.3 : radius;
    const low = [];
    const high = [];
    for (let i = 0; i < sides; i += 1) {
      const a = start + i * turn;
      const px = x + Math.cos(a) * reach;
      const pz = z + Math.sin(a) * reach;
      low.push(this.at(px, y0, pz));
      high.push(this.at(px, y1, pz));
    }
    for (let i = 0; i < sides; i += 1) {
      const j = (i + 1) % sides;
      const a = start + (i + 0.5) * turn;
      this.face([low[i], low[j], high[j], high[i]], this.lit(color, Math.cos(a), 0.1, Math.sin(a)), { key, hit, cull: true });
    }
    this.face(high, css(shade(color, 0.26)), { key, hit, cull: true });
    return key;
  }

  rail(ids, style) {
    this.under.push({ ids, style });
  }

  tag(id, value, style) {
    this.over.push({ id, value, style });
  }

  draw(scene) {
    const flat = this.c.engine.project(Float64Array.from(this.points), this.camera);
    const X = (i) => flat[i * 3];
    const Y = (i) => flat[i * 3 + 1];
    const D = (i) => flat[i * 3 + 2];
    const trail = (ids) => ids.flatMap((i) => [X(i), Y(i)]);
    for (const { ids, style } of this.under) scene.poly(trail(ids), style);

    const seen = this.items.filter((item) => {
      if (!item.cull) return true;
      let area = 0;
      item.ids.forEach((a, i) => {
        const b = item.ids[(i + 1) % item.ids.length];
        area += X(a) * Y(b) - X(b) * Y(a);
      });
      return area < 0;
    });
    const depth = Float64Array.from(seen, (item) =>
      item.key === undefined ? item.ids.reduce((sum, i) => sum + D(i), 0) / item.ids.length : D(item.key),
    );
    for (const index of this.c.engine.order(depth)) {
      const item = seen[index];
      if (item.ball) {
        const [i] = item.ids;
        const r = (item.radius * this.focal) / D(i);
        const x = X(i);
        const y = Y(i);
        scene.disc(x, y, r, {
          hit: item.hit,
          fill: {
            radial: true, x, y, r: r * 1.1, fx: x - r * 0.35, fy: y - r * 0.4,
            stops: [[0, shade(item.color, 0.5)], [0.35, shade(item.color, 0.08)], [1, shade(item.color, -0.42)]],
          },
        });
      } else {
        scene.poly(trail(item.ids), {
          fill: item.open ? undefined : item.fill, stroke: item.fill, width: item.width ?? 0.7, open: item.open, hit: item.hit, alpha: item.alpha,
        });
      }
    }
    for (const { id, value, style } of this.over) {
      scene.text(X(id) + (style.dx ?? 0), Y(id) + (style.dy ?? 0), value, style);
    }
  }
}

