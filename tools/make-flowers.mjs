// Sprays thirty flowers the way people draw them in the garden, and saves
// them as PNGs with nothing behind them in _assets/flowers/:
//
//   node tools/make-flowers.mjs        the same thirty every time
//   node tools/make-flowers.mjs 12     thirty others like them
//
// Everything is the garden's own: the 144 px sheet, the spray brush and its
// three sizes (js/brush.js), one of the stems a new drawing starts with
// (js/stems.js), and the neon colours, a new one with every stroke and never
// the stem's green (js/settings.js). Each line is pushed about by a hand
// (js/hand.js), so nothing is drawn with a ruler. Each PNG is cropped to its
// flower with a little room round it, SCALE times over, every grain a
// hard-edged square as the garden draws them; all at the same scale, so a
// small flower stays small next to a big one.

import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sprayPath, sprayStamp } from '../js/brush.js';
import { drawStem } from '../js/stems.js';
import { mulberry32 } from '../js/noise.js';
import { hand, handLoop } from '../js/hand.js';
import { DEFAULTS } from '../js/settings.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '_assets', 'flowers');
const SEED = Number(process.argv[2] ?? 7) >>> 0;
const ART = 144;
const SCALE = 4;
const TAU = Math.PI * 2;
const STEM = DEFAULTS.stemColor;
const PETALS = DEFAULTS.colors.filter((c) => c.toLowerCase() !== STEM.toLowerCase());
const [THIN, MID, FAT] = DEFAULTS.brushes;

const polar = (cx, cy, r, a) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
// n angles evenly round, starting anywhere, each a little off
const around = (n, rand, jitter = 0.12) => {
  const a0 = rand() * TAU;
  return Array.from({ length: n }, (_, i) => a0 + (i / n) * TAU + (rand() - 0.5) * jitter);
};
const closed = (pts) => [...pts, pts[0]];

// ---------- a sheet, as the studio has it ----------

class Drawing {
  constructor(rand, { brush = MID, single = false } = {}) {
    this.rand = rand;
    this.r = brush;
    this.buf = new Uint8Array(ART * ART);
    this.colors = [];
    this.last = null;
    this.single = single ? this.pick() : null;
  }

  v(hex) {
    let i = this.colors.indexOf(hex);
    if (i < 0) i = this.colors.push(hex) - 1;
    return i + 1;
  }

  // a colour, never the same as the last one when there's a choice
  pick(not = this.last) {
    const list = PETALS.filter((c) => c !== not);
    return list[Math.floor(this.rand() * list.length)];
  }

  // the colour of the next stroke: a new one every time, as in the garden,
  // unless this flower is all one colour
  next() {
    if (this.single) return this.single;
    return (this.last = this.pick());
  }

  // one stroke of the brush through these points
  line(pts, { r = this.r, color = this.next(), wobble = 1 } = {}) {
    const p = pts.length > 1 ? hand(pts, this.rand, { bow: 1.1 * wobble, tremble: 0.3 * wobble }) : pts;
    sprayPath(this.buf, ART, p, r, this.v(color), this.rand);
    return color;
  }

  // a loop round (cx, cy), drawn in one go
  loop(cx, cy, rx, ry, rot = 0, { r = this.r, color = this.next(), lump = 0.1, over = 0.35 } = {}) {
    sprayPath(this.buf, ART, handLoop(cx, cy, rx, ry, rot, this.rand, { lump, over, tremble: 0.3 }), r, this.v(color), this.rand);
    return color;
  }

  // the brush held down in one spot
  dot(x, y, r = this.r, color = this.next()) {
    for (let i = 0; i < 4; i++) sprayStamp(this.buf, ART, x, y, r, this.v(color), this.rand);
    return color;
  }

  // coloured in, solid, with a sprayed edge
  fill(poly, color = this.next()) {
    const v = this.v(color);
    const ys = poly.map((p) => p[1]);
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(ART - 1, Math.ceil(Math.max(...ys))); y++) {
      const xs = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if (yi > y + 0.5 !== yj > y + 0.5) xs.push(((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi);
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(ART - 1, Math.floor(xs[k + 1])); x++) this.buf[y * ART + x] = v;
      }
    }
    sprayPath(this.buf, ART, closed(poly), THIN * 0.8, v, this.rand);
    return color;
  }

  // One of the stems a new drawing starts with, coming up off the bottom of
  // the sheet. Returns where it ends: the flower goes on top of it.
  stem() {
    const v = this.v(STEM);
    drawStem(this.buf, v, this.rand);
    let top = ART;
    for (let i = 0; i < this.buf.length; i++) if (this.buf[i] === v) top = Math.min(top, (i / ART) | 0);
    const xs = [];
    for (let y = top; y < top + 5; y++) for (let x = 0; x < ART; x++) if (this.buf[y * ART + x] === v) xs.push(x);
    xs.sort((a, b) => a - b);
    return [xs[xs.length >> 1], top + 2];
  }

  // a stem of its own, through these points, in the stem's green
  stalk(pts, r = 2.6) {
    sprayPath(this.buf, ART, hand(pts, this.rand, { bow: 1.2, tremble: 0.3 }), r, this.v(STEM), this.rand);
  }
}

// where the middle of a flower R across goes on a stem ending at `top`
const head = ([x, y], R, lift = 0.9) => [x, y - R * lift];

// ---------- the flowers ----------

const ellipseAt = (cx, cy, rx, ry, rot, th) => {
  const x = Math.cos(th) * rx;
  const y = Math.sin(th) * ry;
  return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)];
};

const FLOWERS = [
  ['daisy', { brush: THIN }, (d, rand) => {
    const R = 28;
    const [cx, cy] = head(d.stem(), R, 0.95);
    for (const a of around(8 + Math.floor(rand() * 3), rand)) d.loop(...polar(cx, cy, R * 0.58, a), R * 0.42, R * 0.18, a);
    d.dot(cx, cy, 5);
  }],
  ['tulip', { brush: MID, single: true }, (d) => {
    const s = 21;
    const [cx, cy] = head(d.stem(), s, 1);
    d.line([[cx - s, cy - s * 0.9], [cx - s * 0.95, cy + s * 0.3], [cx - s * 0.45, cy + s], [cx + s * 0.45, cy + s], [cx + s * 0.95, cy + s * 0.3], [cx + s, cy - s * 0.9], [cx + s * 0.45, cy - s * 0.25], [cx, cy - s * 1.05], [cx - s * 0.45, cy - s * 0.25], [cx - s, cy - s * 0.95]]);
  }],
  ['sunflower', { brush: THIN }, (d, rand) => {
    const R = 31;
    const [cx, cy] = head(d.stem(), R, 0.95);
    const n = 15;
    const a0 = rand() * TAU;
    d.line(Array.from({ length: 2 * n + 1 }, (_, i) => polar(cx, cy, i % 2 ? R * 0.52 : R * (0.95 + rand() * 0.1), a0 + (i / (2 * n)) * TAU)), { wobble: 0.5 });
    d.fill(Array.from({ length: 24 }, (_, i) => polar(cx, cy, R * 0.42, (i / 24) * TAU)));
    const seeds = d.pick();
    for (let i = 0; i < 9; i++) d.dot(...polar(cx, cy, R * 0.25 * Math.sqrt(rand()), rand() * TAU), 1.4, seeds);
  }],
  ['rose', { brush: THIN, single: true }, (d) => {
    const R = 26;
    const [cx, cy] = head(d.stem(), R, 0.95);
    d.line(Array.from({ length: 160 }, (_, i) => polar(cx, cy, 1.5 + (i / 159) * R * 0.7, (i / 159) * TAU * 3.1)), { wobble: 0.3 });
    // the outer petals, each a round arc overlapping the next
    for (const a of [-2.3, -0.6, 1.2, 2.7]) {
      d.line(Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return polar(cx, cy, R * (0.72 + 0.3 * Math.sin(Math.PI * t)), a - 0.95 + t * 1.9);
      }), { wobble: 0.3 });
    }
  }],
  ['star', { brush: MID }, (d, rand) => {
    const R = 30;
    const [cx, cy] = head(d.stem(), R, 0.85);
    const a0 = -Math.PI / 2 + (rand() - 0.5) * 0.4;
    d.line(closed(Array.from({ length: 10 }, (_, i) => polar(cx, cy, i % 2 ? R * 0.44 : R, a0 + (i / 10) * TAU))));
    d.dot(cx, cy, 4);
  }],
  ['clover', { brush: MID }, (d, rand) => {
    const R = 28;
    const [cx, cy] = head(d.stem(), R, 0.9);
    const a0 = rand() * 0.5;
    for (let k = 0; k < 4; k++) d.loop(...polar(cx, cy, R * 0.48, a0 + Math.PI / 4 + (k * Math.PI) / 2), R * 0.36, R * 0.36);
  }],
  ['bluebells', { brush: THIN, single: true }, (d, rand) => {
    const arch = [[70, 143], [66, 100], [70, 62], [88, 44], [108, 48], [116, 60]];
    d.stalk(arch);
    for (const [x, y] of [[74, 56], [88, 45], [104, 47], [115, 60]]) {
      const by = y + 6 + rand() * 3;
      d.line([[x, y], [x + 1, by]], { r: 1.8, color: STEM });
      d.line([[x - 6, by], [x - 7, by + 9], [x - 10, by + 14], [x - 4, by + 12], [x, by + 15], [x + 4, by + 12], [x + 10, by + 14], [x + 7, by + 9], [x + 6, by], [x - 6, by]]);
    }
  }],
  ['dandelion', { brush: THIN, single: true }, (d, rand) => {
    const R = 32;
    const [cx, cy] = head(d.stem(), R, 0.9);
    for (const a of around(18, rand, 0.2)) {
      const l = R * (0.8 + rand() * 0.2);
      const tip = polar(cx, cy, l, a);
      d.line([polar(cx, cy, 4, a), tip], { r: 1.6, wobble: 0.4 });
      d.line([polar(...tip, 4, a - 0.9), tip, polar(...tip, 4, a + 0.9)], { r: 1.4, wobble: 0.2 });
    }
    d.dot(cx, cy, 4);
  }],
  ['lollipop', { brush: MID }, (d) => {
    const R = 27;
    const [cx, cy] = head(d.stem(), R, 0.95);
    const spiral = Array.from({ length: 120 }, (_, i) => polar(cx, cy, 2 + (i / 119) * R, (i / 119) * TAU * 2.6));
    for (const [a, b] of [[0, 45], [44, 85], [84, 120]]) d.line(spiral.slice(a, b), { wobble: 0.3 });
  }],
  ['hearts', { brush: THIN }, (d, rand) => {
    const R = 30;
    const [cx, cy] = head(d.stem(), R, 0.95);
    for (const a of around(5, rand)) {
      const [hx, hy] = polar(cx, cy, R * 0.72, a);
      const k = R * 0.021;
      const rot = a - Math.PI / 2; // the point of each heart to the middle
      d.line(Array.from({ length: 41 }, (_, i) => {
        const t = (i / 40) * TAU;
        const x = 16 * Math.sin(t) ** 3 * k;
        const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * k;
        return [hx + x * Math.cos(rot) - y * Math.sin(rot), hy + x * Math.sin(rot) + y * Math.cos(rot)];
      }), { wobble: 0.3 });
    }
    d.dot(cx, cy, 4);
  }],
  ['scribble', { brush: THIN }, (d, rand) => {
    const R = 30;
    const [cx, cy] = head(d.stem(), R, 0.9);
    for (let s = 0; s < 3; s++) {
      let a = rand() * TAU;
      d.line(Array.from({ length: 22 }, () => polar(cx, cy, R * (0.25 + 0.75 * rand()), (a += 0.7 + rand() * 0.8))), { wobble: 0.6 });
    }
  }],
  ['lotus', { brush: THIN }, (d) => {
    const R = 28;
    const [cx, cy] = head(d.stem(), R, 0.7);
    const petal = (bx, by, len, w, lean) => {
      const tip = [bx + Math.sin(lean) * len, by - Math.cos(lean) * len];
      const mid = (k, side) => [bx + Math.sin(lean) * len * k + Math.cos(lean) * w * side, by - Math.cos(lean) * len * k + Math.sin(lean) * w * side];
      d.line([[bx, by], mid(0.45, -1), tip, mid(0.45, 1), [bx, by]], { wobble: 0.5 });
    };
    petal(cx, cy + 10, R * 1.45, 12, 0);
    petal(cx - 3, cy + 11, R * 1.25, 11, -0.55);
    petal(cx + 3, cy + 11, R * 1.25, 11, 0.55);
    petal(cx - 5, cy + 12, R * 1.05, 10, -1.05);
    petal(cx + 5, cy + 12, R * 1.05, 10, 1.05);
  }],
  ['poppy', { brush: FAT * 0.6 }, (d, rand) => {
    const R = 30;
    const [cx, cy] = head(d.stem(), R, 0.85);
    const c = d.next();
    for (const a of around(4, rand, 0.3)) d.loop(...polar(cx, cy, R * 0.45, a), R * 0.5, R * 0.42, a, { color: c, lump: 0.18 });
    const mid = d.pick(c);
    d.fill(Array.from({ length: 20 }, (_, i) => polar(cx, cy, 6, (i / 20) * TAU)), mid);
    for (const a of around(8, rand)) d.line([polar(cx, cy, 7, a), polar(cx, cy, 12, a)], { r: 1.5, color: mid, wobble: 0.2 });
  }],
  ['pompom', { brush: THIN }, (d, rand) => {
    const R = 25;
    const [cx, cy] = head(d.stem(), R, 0.95);
    const placed = [];
    for (let tries = 0; placed.length < 20 && tries < 400; tries++) {
      const p = polar(cx, cy, R * Math.sqrt(rand()), rand() * TAU);
      if (placed.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 8.5)) placed.push(p);
    }
    for (const p of placed) d.loop(...p, 4.5, 4.5, 0, { r: 2 });
  }],
  ['firework', { brush: THIN }, (d, rand) => {
    const R = 34;
    const [cx, cy] = head(d.stem(), R, 0.85);
    for (const a of around(12, rand, 0.25)) {
      const l = R * (0.6 + rand() * 0.4);
      const tip = polar(cx, cy, l, a);
      const c = d.line([polar(cx, cy, 5, a), tip], { wobble: 0.3 });
      for (const b of [-0.8, 0, 0.8]) d.line([polar(...tip, 2, a + b), polar(...tip, 5, a + b)], { r: 1.3, color: c, wobble: 0 });
    }
  }],
  ['smiley', { brush: THIN }, (d, rand) => {
    const R = 32;
    const [cx, cy] = head(d.stem(), R, 0.85);
    for (const a of around(11, rand)) d.loop(...polar(cx, cy, R * 0.8, a), R * 0.2, R * 0.13, a);
    d.loop(cx, cy, R * 0.55, R * 0.55);
    const face = d.next();
    d.dot(cx - 6, cy - 4, 2.4, face);
    d.dot(cx + 6, cy - 4, 2.4, face);
    d.line(Array.from({ length: 9 }, (_, i) => polar(cx, cy - 1, 9, 0.5 + (i / 8) * 2.1)), { color: face, r: 2, wobble: 0.2 });
  }],
  ['fuchsia', { brush: THIN }, (d, rand) => {
    d.stalk([[58, 143], [54, 100], [58, 56], [74, 28], [94, 22], [100, 34]]);
    const [x, y] = [100, 42];
    const k = 1.6; // a big one
    const sepal = d.next();
    // the sepals flick up and out over the skirt
    for (const a of [-2.75, -0.39]) d.line([polar(x, y, 3 * k, a - 1.1), polar(x, y, 17 * k, a), polar(x, y, 3 * k, a + 1.1)], { color: sepal });
    const skirt = d.next();
    d.line([[x - 6 * k, y + 3], [x - 9 * k, y + 14 * k], [x - 4 * k, y + 12 * k], [x, y + 17 * k], [x + 4 * k, y + 12 * k], [x + 9 * k, y + 14 * k], [x + 6 * k, y + 3], [x - 6 * k, y + 3]], { color: skirt });
    for (const dx of [-3, 0, 3]) {
      const end = [x + dx * 2.4, y + 40 + rand() * 6];
      d.line([[x + dx, y + 16 * k], end], { r: 1.4, color: sepal, wobble: 0.3 });
      d.dot(...end, 2.2, sepal);
    }
  }],
  ['cosmos', { brush: THIN }, (d, rand) => {
    const R = 31;
    const [cx, cy] = head(d.stem(), R, 0.9);
    for (const a of around(8, rand)) {
      d.line([polar(cx, cy, 5, a - 0.3), polar(cx, cy, R * 0.9, a - 0.2), polar(cx, cy, R, a - 0.11), polar(cx, cy, R * 0.82, a), polar(cx, cy, R, a + 0.11), polar(cx, cy, R * 0.9, a + 0.2), polar(cx, cy, 5, a + 0.3)], { wobble: 0.4 });
    }
    d.dot(cx, cy, 3.5);
  }],
  ['target', { brush: MID }, (d) => {
    const R = 28;
    const [cx, cy] = head(d.stem(), R, 0.95);
    for (const r of [R, R * 0.72, R * 0.45, R * 0.18]) d.loop(cx, cy, r, r, 0, { lump: 0.06 });
  }],
  ['carnation', { brush: THIN }, (d, rand) => {
    const top = d.stem();
    const R = 27;
    const [cx, cy] = head(top, R, 0.95);
    for (const [r0, n] of [[R, 26], [R * 0.66, 18], [R * 0.33, 10]]) {
      const a0 = rand() * TAU;
      d.line(Array.from({ length: n * 2 + 1 }, (_, i) => polar(cx, cy, i % 2 ? r0 * 0.78 : r0, a0 + (i / (n * 2)) * TAU)), { wobble: 0.3 });
    }
    d.line([[cx - 8, cy + R * 0.9], [top[0], top[1] + 2], [cx + 8, cy + R * 0.9]], { color: STEM, r: 2.2 });
  }],
  ['hibiscus', { brush: THIN }, (d, rand) => {
    const R = 31;
    const [cx, cy] = head(d.stem(), R, 0.85);
    const c = d.next();
    for (const a of around(5, rand)) d.loop(...polar(cx, cy, R * 0.5, a), R * 0.5, R * 0.36, a, { color: c, lump: 0.2 });
    const stamen = d.pick(c);
    const tip = polar(cx, cy, R * 1.05, -0.9);
    d.line([[cx, cy], polar(cx, cy, R * 0.6, -0.75), tip], { color: stamen, r: 2 });
    for (let i = 0; i < 5; i++) d.dot(tip[0] + (rand() - 0.5) * 8, tip[1] + (rand() - 0.5) * 8, 1.8, stamen);
  }],
  ['bubbles', { brush: FAT }, (d, rand) => {
    // the fat brush pressed down round and round, a few times per petal
    const R = 30;
    const [cx, cy] = head(d.stem(), R, 0.9);
    const petal = (x, y, color) => {
      for (const a of [0, 1.6, 3.2, 4.8]) d.dot(...polar(x, y, 3.5, a), FAT, color);
      d.dot(x, y, FAT, color);
    };
    for (const a of around(6, rand)) petal(...polar(cx, cy, R * 0.66, a), d.next());
    petal(cx, cy, d.next());
  }],
  ['infinity', { brush: THIN }, (d, rand) => {
    const R = 31;
    const [cx, cy] = head(d.stem(), R, 0.9);
    const a0 = rand() * TAU;
    for (let k = 0; k < 3; k++) {
      const rot = a0 + (k * Math.PI) / 3;
      d.line(Array.from({ length: 61 }, (_, i) => {
        const t = (i / 60) * TAU;
        const s = 1 + Math.sin(t) ** 2;
        const x = (R * Math.cos(t)) / s;
        const y = (R * Math.sin(t) * Math.cos(t)) / s;
        return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)];
      }), { wobble: 0.3 });
    }
  }],
  ['geometric', { brush: THIN }, (d, rand) => {
    const R = 31;
    const [cx, cy] = head(d.stem(), R, 0.9);
    for (const a of around(6, rand, 0.05)) d.line(closed([polar(cx, cy, 8, a - 0.42), polar(cx, cy, R, a), polar(cx, cy, 8, a + 0.42)]), { wobble: 0.3 });
    d.line(closed(Array.from({ length: 6 }, (_, i) => polar(cx, cy, 6, (i / 6) * TAU))), { wobble: 0.1 });
  }],
  ['lavender', { brush: THIN }, (d, rand) => {
    d.stalk([[72, 143], [70, 110], [73, 70], [76, 30]]);
    // lavender's own colours, one or the other a bud at a time
    const buds = ['#7c3aff', '#2d5bff', '#ff1fb4'];
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const y = 32 + t * 50;
      const x = 76 - t * 3;
      const w = 5.5 - t * 1.5;
      d.loop(x - 7, y, w, 3.2, -0.6, { r: 1.8, color: buds[(i + 1) % 2] });
      d.loop(x + 7, y + 3, w, 3.2, 0.6, { r: 1.8, color: buds[i % 2] });
    }
    d.dot(77, 25, 2.6, buds[2]);
  }],
  ['flytrap', { brush: THIN }, (d, rand) => {
    // two jaws hinged on the stem, wide open to the right, teeth pointing in
    const R = 30;
    const top = d.stem();
    const [cx, cy] = [top[0] + 14, top[1] - 26];
    const teeth = d.pick();
    for (const side of [-1, 1]) {
      const jaw = [cx + 4, cy + side * R * 0.42, R * 0.75, R * 0.3, side * 0.5];
      const c = d.loop(jaw[0], jaw[1], jaw[2], jaw[3], jaw[4], { over: 0.1 });
      for (let k = 0; k < 6; k++) {
        const th = side < 0 ? 0.35 + k * 0.4 : -0.35 - k * 0.4;
        const p = ellipseAt(...jaw, th);
        const n = [p[0] - jaw[0], p[1] - jaw[1]];
        const l = Math.hypot(...n);
        d.line([p, [p[0] + (n[0] / l) * 8, p[1] + (n[1] / l) * 8]], { r: 1.6, color: teeth, wobble: 0 });
      }
      d.dot(cx + 6, cy + side * R * 0.45, 2.2, c);
    }
    d.line([top, [cx - R * 0.45, cy]], { color: STEM, r: 2.4 });
  }],
  ['eyeball', { brush: THIN }, (d, rand) => {
    const R = 32;
    const [cx, cy] = head(d.stem(), R, 0.85);
    for (const a of around(14, rand, 0.1)) d.line([polar(cx, cy, R * 0.62, a), polar(cx, cy, R * (0.9 + rand() * 0.12), a)], { r: 1.8, wobble: 0.2 });
    const lid = d.next();
    d.line(Array.from({ length: 13 }, (_, i) => [cx - R * 0.55 + (i / 12) * R * 1.1, cy - Math.sin((i / 12) * Math.PI) * R * 0.38]), { color: lid, wobble: 0.3 });
    d.line(Array.from({ length: 13 }, (_, i) => [cx - R * 0.55 + (i / 12) * R * 1.1, cy + Math.sin((i / 12) * Math.PI) * R * 0.38]), { color: lid, wobble: 0.3 });
    d.fill(Array.from({ length: 20 }, (_, i) => polar(cx, cy, R * 0.25, (i / 20) * TAU)));
    d.dot(cx + 1, cy, 2.6);
  }],
  ['thistle', { brush: THIN }, (d, rand) => {
    const top = d.stem();
    const [cx, cy] = [top[0], top[1] - 10];
    const bulb = d.fill(Array.from({ length: 24 }, (_, i) => polar(cx, cy + 1, 11 + Math.sin(i * 1.7) * 0.8, (i / 24) * TAU)));
    const crown = d.pick(bulb);
    for (let i = 0; i < 15; i++) {
      const a = -Math.PI + 0.35 + (i / 14) * (Math.PI - 0.7);
      d.line([polar(cx, cy - 4, 9, a), polar(cx, cy - 4, 24 + rand() * 9, a + (rand() - 0.5) * 0.15)], { r: 1.7, color: crown, wobble: 0.3 });
    }
  }],
  ['bouquet', { brush: THIN }, (d, rand) => {
    const tips = [[46, 52], [74, 38], [102, 50]];
    for (const t of tips) d.stalk([[72, 143], [72, 110], [(72 + t[0]) / 2, (100 + t[1]) / 2], t]);
    for (const [x, y] of tips) {
      const R = 13 + rand() * 3;
      for (const a of around(7, rand)) d.loop(...polar(x, y, R * 0.55, a), R * 0.42, R * 0.2, a, { r: 1.8 });
      d.dot(x, y, 2.8);
    }
  }],
  ['loopy', { brush: THIN }, (d, rand) => {
    const R = 32;
    const [cx, cy] = head(d.stem(), R, 0.9);
    const [a, b, h] = [5, 3, 0.55 + rand() * 0.2];
    const pts = Array.from({ length: 241 }, (_, i) => {
      const t = (i / 240) * TAU * b;
      const k = (a - b) / b;
      const x = ((a - b) * Math.cos(t) + h * b * Math.cos(k * t)) / a;
      const y = ((a - b) * Math.sin(t) - h * b * Math.sin(k * t)) / a;
      return [cx + x * R * 1.2, cy + y * R * 1.2];
    });
    for (const [s, e] of [[0, 82], [80, 162], [160, 241]]) d.line(pts.slice(s, e), { wobble: 0.25 });
  }],
];

// ---------- out ----------

const MARGIN = 4; // art px of empty room round each flower

function savePng(file, d) {
  let [x0, y0, x1, y1] = [ART, ART, -1, -1];
  for (let i = 0; i < d.buf.length; i++) {
    if (!d.buf[i]) continue;
    const x = i % ART;
    const y = (i / ART) | 0;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  x0 -= MARGIN;
  y0 -= MARGIN;
  const W = (x1 + MARGIN - x0 + 1) * SCALE;
  const H = (y1 + MARGIN - y0 + 1) * SCALE;
  const rgb = d.colors.map((c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)));
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ax = x0 + ((x / SCALE) | 0);
      const ay = y0 + ((y / SCALE) | 0);
      const v = ax >= 0 && ay >= 0 && ax < ART && ay < ART ? d.buf[ay * ART + ax] : 0;
      if (v) raw.set([...rgb[v - 1], 255], y * (W * 4 + 1) + 1 + x * 4);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8 bit RGBA
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]));
  return [W, H];
}

fs.mkdirSync(OUT, { recursive: true });
FLOWERS.forEach(([name, opts, draw], i) => {
  const rand = mulberry32((SEED * 7919 + i * 104729) >>> 0);
  const d = new Drawing(rand, opts);
  draw(d, rand);
  const file = path.join(OUT, `${String(i + 1).padStart(2, '0')}-${name}.png`);
  const [w, h] = savePng(file, d);
  console.log(`${path.relative(ROOT, file)}  ${w}×${h}`);
});
