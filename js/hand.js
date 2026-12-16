// A hand to spray with, for pictures drawn by code rather than ahead of time
// like the ones in img/ (tools/make-flowers.mjs uses it). The same brush
// people draw flowers with (brush.js), and the same hand as
// tools/make-assets.mjs: lines bow, tremble and don't quite meet, so nothing
// looks drawn with a ruler or a compass.

import { sprayLine, sprayStamp } from './brush.js';
import { Picture } from './picture.js';

const TAU = Math.PI * 2;

// Smooth random wandering between -1 and 1 over t = 0..1, turning about
// `bends` times: a hand drifts slowly and trembles a little, it doesn't jitter.
export function drift(rand, bends = 2) {
  const n = Math.max(1, Math.round(bends));
  const k = Array.from({ length: n + 3 }, () => rand() * 2 - 1);
  return (t) => {
    const x = 1 + Math.min(1, Math.max(0, t)) * n;
    const i = Math.min(n, Math.floor(x));
    const f = x - i;
    const [p0, p1, p2, p3] = [k[i - 1], k[i], k[i + 1], k[i + 2]];
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
  };
}

// A soft curve through the points (Catmull-Rom), n + 1 samples.
export function spline(pts, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const k = (i / n) * (pts.length - 1);
    const a = Math.min(pts.length - 2, Math.floor(k));
    const f = k - a;
    const p0 = pts[Math.max(0, a - 1)];
    const p1 = pts[a];
    const p2 = pts[a + 1];
    const p3 = pts[Math.min(pts.length - 1, a + 2)];
    const cr = (q0, q1, q2, q3) =>
      0.5 * (2 * q1 + (q2 - q0) * f + (2 * q0 - 5 * q1 + 4 * q2 - q3) * f * f + (3 * q1 - q0 - 3 * q2 + q3) * f * f * f);
    out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
  }
  return out;
}

const lengthOf = (pts) => pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

// A line drawn by hand through the given points: it bows to one side and
// back and trembles. Its ends stay where they're put.
export function hand(pts, rand, { bow = 1.6, tremble = 0.45 } = {}) {
  const len = lengthOf(pts);
  const n = Math.max(10, Math.round(len / 1.3));
  const base = spline(pts, n);
  const swerve = drift(rand, 1 + rand() * 2.5);
  const shake = drift(rand, Math.max(3, len / 7));
  return base.map(([x, y], i) => {
    const a = base[Math.max(0, i - 1)];
    const b = base[Math.min(n, i + 1)];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    const t = i / n;
    const o = swerve(t) * bow * Math.sin(Math.PI * t) + shake(t) * tremble;
    return [x - (ty / l) * o, y + (tx / l) * o];
  });
}

// A loop drawn by hand round (cx, cy), lumpy where the hand drifts, carrying
// on a little past where it started (`over`, in radians).
export function handLoop(cx, cy, rx, ry, rot, rand, { lump = 0.1, over = 0.5, tremble = 0.4, bends = 3 } = {}) {
  const start = rand() * TAU;
  const sweep = TAU + over * (0.4 + 0.6 * rand());
  const swell = drift(rand, bends);
  const n = Math.max(24, Math.round(((rx + ry) * sweep) / 2.4));
  const shake = drift(rand, Math.max(4, ((rx + ry) * sweep) / 14));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const th = start + t * sweep;
    const r0 = (rx * ry) / Math.hypot(ry * Math.cos(th), rx * Math.sin(th));
    const r = r0 * (1 + lump * swell(t)) + shake(t) * tremble;
    pts.push([cx + Math.cos(th + rot) * r, cy + Math.sin(th + rot) * r]);
  }
  return pts;
}

// A sheet of w × h art px to spray on, turned into a Picture when it's done.
// brush.js works on square buffers, so the sheet is a square cropped at the end.
export class Sheet {
  constructor(w, h) {
    this.w = Math.ceil(w);
    this.h = Math.ceil(h);
    this.size = Math.max(this.w, this.h);
    this.buf = new Uint8Array(this.size * this.size);
    this.colors = [];
  }

  v(hex) {
    let i = this.colors.indexOf(hex);
    if (i < 0) i = this.colors.push(hex) - 1;
    return i + 1;
  }

  // Spray along a line, pressing harder and lighter as it goes and lifting a
  // little at the ends; `to` thins (or fattens) it toward the end.
  draw(pts, r, hex, rand, { to = r, press = 0.2 } = {}) {
    const v = this.v(hex);
    const p = drift(rand, 2 + rand() * 3);
    const n = pts.length - 1;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const ends = 0.82 + 0.18 * Math.min(1, t * 8, (1 - t) * 8);
      const rr = (r + (to - r) * t) * (1 + press * p(t)) * ends;
      sprayLine(this.buf, this.size, ...pts[i - 1], ...pts[i], Math.max(0.9, rr), v, rand);
    }
  }

  stamp(x, y, r, hex, rand) {
    sprayStamp(this.buf, this.size, x, y, r, this.v(hex), rand);
  }

  // Colour in the inside of an outline, solid (its edge is left to whatever
  // is sprayed along it afterwards).
  fill(poly, hex) {
    const v = this.v(hex);
    const { size, buf } = this;
    const ys = poly.map((p) => p[1]);
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const y1 = Math.min(this.h - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) {
      const yc = y + 0.5;
      const xs = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if (yi > yc !== yj > yc) xs.push(((xj - xi) * (yc - yi)) / (yj - yi) + xi);
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, Math.ceil(xs[k] - 0.5));
        const b = Math.min(this.w - 1, Math.floor(xs[k + 1] - 0.5));
        if (b >= a) buf.fill(v, y * size + a, y * size + b + 1);
      }
    }
  }

  // (`fine`: the sheet was sprayed that many grains to each px of the
  // picture, like the pictures in img/ named @2x)
  picture(fine = 1) {
    const { w, h, size, buf } = this;
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) out.set(buf.subarray(y * size, y * size + w), y * w);
    return new Picture(out, w, h, this.colors.length ? this.colors : ['#000000'], fine);
  }
}
