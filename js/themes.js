// The flower of the day: a prompt for what to draw, a different one each
// day, the same for everyone (it goes by the date, so nobody has to choose it).
// Dev mode can pick another to try (settings.theme), and fill the garden with
// flowers that fit it, to see how a day of them might look (js/main.js keeps
// those to this browser).
//
// Each theme draws its own example flowers with the spray brush people use,
// laid out in BASE px like the seed flowers (js/seed.js), with a stem coming
// up from the bottom of the paper so they stand in the ground like drawings do.

import { ART, BASE, DETAIL } from './config.js';
import { sprayPath, sprayStamp } from './brush.js';
import { loop, wobble } from './seed.js';
import { settings } from './settings.js';
import { mulberry32 } from './noise.js';

const TAU = Math.PI * 2;
const GROUND = BASE - 3;

// the garden's neon colours (config.js), and the ink
const C = {
  red: '#ff1744', pink: '#ff1fb4', orange: '#ff6a00', yellow: '#ffd000', green: '#00e65c',
  sky: '#00b4ff', blue: '#2d5bff', violet: '#7c3aff', ink: '#161418',
};

// ---------- spraying, in BASE px ----------

const fine = (pts) => pts.map(([x, y]) => [x * DETAIL, y * DETAIL]);
const path = (buf, pts, r, v, rand) => sprayPath(buf, ART, fine(pts), r * DETAIL, v, rand);
const ring = (buf, cx, cy, rx, ry, rot, r, v, rand, wob = 1) => path(buf, loop(cx, cy, rx, ry, rot, rand, wob), r, v, rand);
const dot = (buf, x, y, r, v, rand) => sprayStamp(buf, ART, x * DETAIL, y * DETAIL, r * DETAIL, v, rand);
const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const jit = (rand, a) => (rand() - 0.5) * 2 * a;

// A wobbly line through the points given, smoothed a little.
function line(pts, rand, wob = 0.8, n = 24) {
  const wb = wobble(rand, wob);
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([ax + (bx - ax) * t + wb(i + t), ay + (by - ay) * t + wb(i + t + 5)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// A stem from the bottom of the paper up to (x, y), bowed sideways by `bend`,
// with leaves along it ([where along 0..1, side ±1, size]).
function stem(buf, x, y, v, rand, { bend = jit(rand, 8), leaves = [[0.35 + rand() * 0.2, pick(rand, [-1, 1]), 9]], r = 3.4, from = 72 + jit(rand, 6) } = {}) {
  const wb = wobble(rand, 1);
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    pts.push([from + (x - from) * t + Math.sin(t * Math.PI) * bend + wb(t * 4), GROUND + (y - GROUND) * t]);
  }
  path(buf, pts, r, v, rand);
  for (const [at, side, size] of leaves) {
    const [lx, ly] = pts[Math.round(at * 36)];
    const a = side > 0 ? -0.5 : Math.PI + 0.5;
    ring(buf, lx + Math.cos(a) * size, ly + Math.sin(a) * size, size, size * 0.42, a, r * 0.85, v, rand, 0.6);
  }
  return pts;
}

// Petals round a middle: `n` loops, each `len` long.
function petals(buf, cx, cy, n, len, width, r, v, rand, rot = rand() * TAU) {
  for (let k = 0; k < n; k++) {
    const a = rot + (k / n) * TAU;
    ring(buf, cx + Math.cos(a) * len, cy + Math.sin(a) * len, len * 0.78, width, a, r, v, rand, 0.9);
  }
}

// A heart, as one outline, `s` across, pointing down.
function heart(cx, cy, s, rot = 0) {
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * TAU;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    const k = s / 34;
    pts.push([cx + (x * Math.cos(rot) - y * Math.sin(rot)) * k, cy + (x * Math.sin(rot) + y * Math.cos(rot)) * k]);
  }
  return pts;
}

// Two eyes, looking somewhere, `big` across.
function eyes(buf, cx, cy, gap, big, v, rand, { look = [jit(rand, 1), jit(rand, 1)], wide = true } = {}) {
  for (const s of [-1, 1]) {
    const x = cx + s * gap;
    if (wide) ring(buf, x, cy, big, big, 0, 1.4, v, rand, 0.3);
    dot(buf, x + look[0] * big * 0.35, cy + look[1] * big * 0.35, big * 0.45, v, rand);
  }
}

// ---------- the themes ----------

// Each: id, the prompt (what to draw, said playfully), and draw(buf, rand),
// which sprays one example into buf and gives back its colours (pixel value
// v is colours[v - 1]). Colour 1 is always the stem's green.
export const THEMES = [
  {
    id: 'coffee',
    prompt: 'a flower that had way too much coffee',
    draw(buf, rand) {
      const cx = 72 + jit(rand, 8), cy = 50 + jit(rand, 6), R = 30 + rand() * 6;
      stem(buf, cx, cy + R * 0.5, 1, rand, { bend: jit(rand, 14) });
      // a jagged, buzzing head
      const pts = [];
      const n = 14 + Math.floor(rand() * 6);
      for (let i = 0; i <= n * 2; i++) {
        const a = (i / (n * 2)) * TAU;
        const rr = (i % 2 ? R * 0.55 : R) * (0.85 + rand() * 0.3);
        pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      }
      path(buf, pts, 3.2, 2, rand);
      eyes(buf, cx, cy - 2, 7, 5.5, 4, rand, { look: [0, 0] });
      // jitters round it
      for (let k = 0; k < 6; k++) {
        const a = rand() * TAU, d = R + 8 + rand() * 6;
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        path(buf, [[x - 3, y], [x, y - 2], [x + 3, y]], 1.6, 3, rand);
      }
      return [C.green, pick(rand, [C.orange, C.yellow, C.red]), C.ink, C.ink];
    },
  },
  {
    id: 'moon',
    prompt: 'a flower that grew on the moon',
    draw(buf, rand) {
      const cx = 72 + jit(rand, 8), cy = 46 + jit(rand, 6), R = 32 + rand() * 6;
      // a stem that floats about, curling, with hardly any weight
      const pts = [];
      const from = 72 + jit(rand, 6);
      for (let i = 0; i <= 60; i++) {
        const t = i / 60;
        const curl = Math.sin(t * TAU * 1.5) * 10 * (1 - t);
        pts.push([from + (cx - from) * t + curl, GROUND + (cy + R - GROUND) * t]);
      }
      path(buf, pts, 3, 1, rand);
      // a crescent: an outer arc and an inner one
      const side = pick(rand, [-1, 1]);
      const arc = (rx, off) => {
        const out = [];
        for (let i = 0; i <= 30; i++) {
          const a = -Math.PI / 2 + (i / 30) * Math.PI;
          out.push([cx + off + side * Math.cos(a) * rx, cy + Math.sin(a) * R]);
        }
        return out;
      };
      path(buf, [...arc(R, 0), ...arc(R * 0.45, side * -R * 0.15).reverse()], 3.2, 2, rand);
      // craters, and a star nearby
      dot(buf, cx + side * R * 0.55, cy - 6, 2.2, 3, rand);
      dot(buf, cx + side * R * 0.7, cy + 8, 1.6, 3, rand);
      const sx = cx - side * (R + 8), sy = cy - R * 0.6;
      for (const a of [0, 1, 2, 3]) path(buf, [[sx, sy], [sx + Math.cos(a * Math.PI / 2) * 6, sy + Math.sin(a * Math.PI / 2) * 6]], 1.4, 3, rand);
      return [C.green, pick(rand, [C.yellow, C.violet]), C.sky];
    },
  },
  {
    id: 'hat',
    prompt: 'a flower wearing a tiny hat',
    draw(buf, rand) {
      const cx = 72 + jit(rand, 8), cy = 58 + jit(rand, 5), len = 14 + rand() * 4;
      stem(buf, cx, cy + len, 1, rand);
      petals(buf, cx, cy, 5 + Math.floor(rand() * 3), len, len * 0.5, 3, 2, rand);
      ring(buf, cx, cy, len * 0.45, len * 0.45, 0, 3, 3, rand, 0.6);
      // the hat, tipped a little, on top of the head
      const tilt = jit(rand, 0.25);
      const hx = cx + jit(rand, 3), hy = cy - len * 1.75;
      const rot = ([x, y]) => [hx + x * Math.cos(tilt) - y * Math.sin(tilt), hy + x * Math.sin(tilt) + y * Math.cos(tilt)];
      const w = 10 + rand() * 3, h = 14 + rand() * 5;
      path(buf, [[-w * 1.9, 0], [w * 1.9, 0]].map(rot), 2.8, 4, rand);
      path(buf, [[-w, 0], [-w * 0.9, -h], [w * 0.9, -h], [w, 0]].map(rot), 2.8, 4, rand);
      path(buf, [[-w * 0.95, -3], [w * 0.95, -3]].map(rot), 2, 5, rand);
      return [C.green, pick(rand, [C.pink, C.yellow, C.sky]), C.orange, C.ink, pick(rand, [C.red, C.violet])];
    },
  },
  {
    id: 'sleepy',
    prompt: 'a very, very sleepy flower',
    draw(buf, rand) {
      // the stem arches over, and the head hangs down from its end
      const side = pick(rand, [-1, 1]);
      const from = 72 - side * 14 + jit(rand, 4);
      const top = 40 + jit(rand, 6);
      const tip = [72 + side * (22 + rand() * 6), 70 + jit(rand, 5)];
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const x = from + (tip[0] - from) * t;
        const y = GROUND + (tip[1] - GROUND) * t - Math.sin(t * Math.PI) * (GROUND - top) * 0.75;
        pts.push([x, y]);
      }
      path(buf, pts, 3.2, 1, rand);
      const hx = tip[0] + side * 4, hy = tip[1] + 14;
      petals(buf, hx, hy, 6, 10, 5, 2.8, 2, rand);
      ring(buf, hx, hy, 7, 7, 0, 2.6, 3, rand, 0.4);
      // eyes shut
      for (const s of [-1, 1]) path(buf, [[hx + s * 4 - 2, hy], [hx + s * 4, hy + 1.5], [hx + s * 4 + 2, hy]], 1.2, 4, rand);
      // z z z
      let zx = hx - side * 18, zy = hy - 26;
      for (const k of [5, 7, 9]) {
        path(buf, [[zx, zy], [zx + k, zy], [zx, zy + k], [zx + k, zy + k]], 1.5, 4, rand);
        zx -= side * (k + 3);
        zy -= k + 3;
      }
      return [C.green, pick(rand, [C.violet, C.sky, C.blue]), C.yellow, C.ink];
    },
  },
  {
    id: 'circles',
    prompt: 'a flower made only of circles',
    draw(buf, rand) {
      const cx = 72 + jit(rand, 8), cy = 52 + jit(rand, 5), R = 18 + rand() * 6;
      stem(buf, cx, cy + R + 8, 1, rand, { leaves: [] });
      // round leaves
      ring(buf, cx - 16, 108 + jit(rand, 6), 9, 9, 0, 2.8, 1, rand, 0.5);
      ring(buf, cx + 15, 118 + jit(rand, 6), 7, 7, 0, 2.8, 1, rand, 0.5);
      const n = 7 + Math.floor(rand() * 3);
      const rot = rand() * TAU;
      for (let k = 0; k < n; k++) {
        const a = rot + (k / n) * TAU;
        ring(buf, cx + Math.cos(a) * R, cy + Math.sin(a) * R, R * 0.45, R * 0.45, 0, 2.6, 2, rand, 0.4);
      }
      ring(buf, cx, cy, R * 0.5, R * 0.5, 0, 2.6, 3, rand, 0.4);
      ring(buf, cx, cy, R * 0.22, R * 0.22, 0, 2.2, 2, rand, 0.3);
      // bubbles floating up
      for (let k = 0; k < 4; k++) ring(buf, cx + jit(rand, 34), cy - R - 10 - rand() * 20, 2 + rand() * 3, 2 + rand() * 3, 0, 1.4, 3, rand, 0.2);
      return [C.green, pick(rand, [C.pink, C.orange, C.sky]), pick(rand, [C.yellow, C.violet])];
    },
  },
  {
    id: 'shy',
    prompt: 'the shyest flower in the garden',
    draw(buf, rand) {
      const side = pick(rand, [-1, 1]);
      const cx = 72 + side * 9 + jit(rand, 4), cy = 62 + jit(rand, 5);
      stem(buf, cx, cy + 10, 1, rand, { leaves: [] });
      // a head peeking out, one eye showing, blushing
      petals(buf, cx, cy, 6, 12, 6, 2.8, 2, rand);
      ring(buf, cx, cy, 6, 6, 0, 2.6, 3, rand, 0.4);
      dot(buf, cx + side * 4, cy - 2, 1.8, 4, rand);
      dot(buf, cx + side * 9, cy + 2, 2.6, 5, rand);
      // hiding behind a huge leaf, sprayed solid so it covers the rest
      const lx = cx - side * 13, ly = cy + 12, rot = side > 0 ? -1.0 : Math.PI + 1.0;
      for (let k = 1; k > 0.05; k -= 0.12) ring(buf, lx, ly, 27 * k, 15 * k, rot, 3, 1, rand, 0.5 * k);
      path(buf, [[lx + side * 18, ly + 14], [lx - side * 16, ly - 14]], 1.6, 6, rand);
      path(buf, [[cx - side * 4, 128], [lx + side * 12, ly + 10]], 3, 1, rand);
      return [C.green, pick(rand, [C.yellow, C.sky, C.violet]), C.orange, C.ink, C.pink, '#00a843'];
    },
  },
  {
    id: 'sea',
    prompt: 'a flower from the bottom of the sea',
    draw(buf, rand) {
      const cx = 72 + jit(rand, 8), by = 96 + jit(rand, 6);
      // a short, sturdy foot
      path(buf, line([[cx - 6, GROUND], [cx - 4, by + 6]], rand, 0.4), 3.4, 1, rand);
      path(buf, line([[cx + 6, GROUND], [cx + 4, by + 6]], rand, 0.4), 3.4, 1, rand);
      ring(buf, cx, by, 16, 7, 0, 3, 2, rand, 0.6);
      // tentacles waving up
      const n = 7 + Math.floor(rand() * 3);
      for (let k = 0; k < n; k++) {
        const a = -Math.PI + 0.35 + (k / (n - 1)) * (Math.PI - 0.7);
        const len = 30 + rand() * 18;
        const ph = rand() * TAU;
        const pts = [];
        for (let i = 0; i <= 20; i++) {
          const t = i / 20;
          const d = len * t;
          const sway = Math.sin(t * 6 + ph) * 4 * t;
          pts.push([cx + Math.cos(a) * (14 + d) - Math.sin(a) * sway, by - 3 + Math.sin(a) * (6 + d) + Math.cos(a) * sway]);
        }
        path(buf, pts, 2.4, 3, rand);
        dot(buf, ...pts[pts.length - 1], 2.6, 4, rand);
      }
      for (let k = 0; k < 4; k++) ring(buf, cx + jit(rand, 40), 18 + rand() * 30, 2 + rand() * 2.5, 2 + rand() * 2.5, 0, 1.3, 5, rand, 0.2);
      return [C.green, C.orange, pick(rand, [C.pink, C.violet, C.red]), C.yellow, C.sky];
    },
  },
  {
    id: 'creature',
    prompt: "a flower that's secretly a little creature",
    draw(buf, rand) {
      const cx = 72 + jit(rand, 8), cy = 54 + jit(rand, 5), len = 15 + rand() * 4;
      // legs, not a stem, and feet standing on the ground
      for (const s of [-1, 1]) {
        const fx = cx + s * (9 + rand() * 4);
        path(buf, line([[cx + s * 4, cy + len], [fx, GROUND - 4]], rand, 0.7), 3, 1, rand);
        ring(buf, fx + s * 4, GROUND - 3, 6, 2.6, 0, 2.4, 1, rand, 0.3);
      }
      // a little arm, waving
      const s = pick(rand, [-1, 1]);
      path(buf, line([[cx + s * 6, cy + len + 12], [cx + s * 24, cy + len + 2], [cx + s * 28, cy + len - 8]], rand, 0.5, 10), 2.4, 1, rand);
      petals(buf, cx, cy, 8, len, len * 0.42, 2.8, 2, rand);
      ring(buf, cx, cy, len * 0.75, len * 0.75, 0, 2.8, 3, rand, 0.5);
      eyes(buf, cx, cy - 3, 5, 3.6, 4, rand);
      path(buf, [[cx - 5, cy + 4], [cx, cy + 7], [cx + 5, cy + 4]], 1.4, 4, rand);
      return [C.green, pick(rand, [C.violet, C.red, C.orange]), C.yellow, C.ink];
    },
  },
  {
    id: 'love',
    prompt: "a flower that's head over heels in love",
    draw(buf, rand) {
      const cx = 72 + jit(rand, 8), cy = 52 + jit(rand, 5), len = 15 + rand() * 4;
      stem(buf, cx, cy + len * 0.6, 1, rand);
      const n = 5;
      const rot = rand() * TAU;
      for (let k = 0; k < n; k++) {
        const a = rot + (k / n) * TAU;
        path(buf, heart(cx + Math.cos(a) * len, cy + Math.sin(a) * len, len * 1.05, a - Math.PI / 2), 2.8, 2, rand);
      }
      ring(buf, cx, cy, 6, 6, 0, 2.8, 3, rand, 0.4);
      // little hearts floating off
      for (let k = 0; k < 3; k++) path(buf, heart(cx + jit(rand, 40), 16 + rand() * 18, 7 + rand() * 4, jit(rand, 0.4)), 1.6, 2, rand);
      return [C.green, pick(rand, [C.red, C.pink]), C.yellow];
    },
  },
  {
    id: 'rain',
    prompt: 'a flower ready for a rainy day',
    draw(buf, rand) {
      const cx = 72 + jit(rand, 8), cy = 48 + jit(rand, 5), R = 30 + rand() * 6;
      // the stem is the handle, hooked at the bottom
      const pts = line([[cx, cy], [cx + jit(rand, 2), GROUND - 14]], rand, 0.5);
      path(buf, pts, 3, 1, rand);
      path(buf, [[cx, GROUND - 14], [cx + 2, GROUND - 6], [cx - 6, GROUND - 3], [cx - 10, GROUND - 8]], 3, 1, rand);
      // the head is an umbrella: a dome with a scalloped edge
      const dome = [];
      for (let i = 0; i <= 30; i++) {
        const a = Math.PI + (i / 30) * Math.PI;
        dome.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R * 0.75]);
      }
      const scallops = [];
      const k = 5;
      for (let j = 0; j < k; j++) {
        const x0 = cx + R - (j / k) * 2 * R, x1 = cx + R - ((j + 1) / k) * 2 * R;
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          scallops.push([x0 + (x1 - x0) * t, cy + Math.sin(t * Math.PI) * 5]);
        }
      }
      path(buf, [...dome, ...scallops], 3.2, 2, rand);
      for (let j = 1; j < k; j++) path(buf, [[cx, cy - R * 0.75], [cx + R - (j / k) * 2 * R, cy + 2]], 1.6, 2, rand);
      // raindrops
      for (let d = 0; d < 6; d++) {
        const x = 18 + rand() * 108, y = 10 + rand() * 30;
        if (Math.abs(x - cx) < R * 0.9 && y > cy - R) continue;
        path(buf, [[x, y], [x - 2, y + 5], [x, y + 7], [x + 2, y + 5], [x, y]], 1.3, 3, rand);
      }
      return [C.green, pick(rand, [C.yellow, C.red, C.pink]), C.sky];
    },
  },
];

const byId = new Map(THEMES.map((t) => [t.id, t]));

// The theme of a day: one after another, a new one each local day.
export function themeOn(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return THEMES[((day % THEMES.length) + THEMES.length) % THEMES.length];
}

// The theme in use here: today's, unless another's been picked in dev mode.
export function currentTheme() {
  return byId.get(settings.theme) || themeOn();
}

// The theme `step` along from the current one (for dev mode's ‹ ›).
export function themeAfter(step) {
  const i = THEMES.indexOf(currentTheme());
  return THEMES[(i + step + THEMES.length) % THEMES.length];
}

// `n` example flowers for a theme: [{ pixels, colors }].
export function exampleFlowers(theme, n, seed = (Math.random() * 2 ** 32) >>> 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const rand = mulberry32(seed + i * 7919);
    const pixels = new Uint8Array(ART * ART);
    const colors = theme.draw(pixels, rand);
    out.push({ pixels, colors });
  }
  return out;
}
