// Sprays the lake and the path to it, with the same hand and brush as the tree
// and the gate (tools/make-assets.mjs), and saves them as PNGs in img/:
//
//   path-small@2x.png   stepping stones in the garden, coming forward and
//                       running off the bottom of the screen, to who knows
//                       where (js/places.js)
//   fish-small@2x.png   the little fish that jumps up from down there when the
//                       path is wanted
//   lake@2x.png         the lake the path leads to: its shore, reeds and stones,
//                       a frame round its water (js/lake.js)
//   lake-water@2x.png   its water, on its own: the camera is shown in its shape
//
//   node tools/make-lake.mjs        same pictures every time
//   node tools/make-lake.mjs 12     different wobbles
//
// It only writes these four, so the other pictures stay as they are.

import { Sheet, hand, handLoop, handShape, grass, fine } from './make-assets.mjs';
import { mulberry32 } from '../js/noise.js';

const SEED = Number(process.argv[2] ?? 2026) >>> 0;
const TAU = Math.PI * 2;

const GREEN = '#16e600'; // reeds and grass, like the fence and the tree
const SHORE = '#2d5bff';
const WATER = '#00b4ff';
const STONE = '#ffd000';
const FISH = '#ff6a00';
const INK = '#2a2530';

// A pond's outline: an ellipse gone lumpy in a few slow waves, the same every
// time it's asked for, so the water and the shore drawn round it agree.
function pond(rx, ry, rand) {
  const waves = [2, 3, 5].map((n) => [n, rand() * TAU, (0.035 + rand() * 0.035) / (n / 2)]);
  return (th) => {
    const r = (rx * ry) / Math.hypot(ry * Math.cos(th), rx * Math.sin(th));
    return r * (1 + waves.reduce((a, [n, ph, amp]) => a + amp * Math.sin(n * th + ph), 0));
  };
}

// The water: sprayed inside the outline. With `solidTo`, everything inside
// the outline moved out that far (in px of the drawing; out to the middle of
// the shore line, say) is filled in solid too, so no specks of paper show
// through anywhere the shore doesn't cover (the camera shows wherever there's
// water, and its edge goes under the shore's thick middle).
function water(s, cx, cy, radius, rand, r = 3, { solidTo = null } = {}) {
  const outline = handShape(cx, cy, 0, (th) => radius(th) - 1.5, rand, { lump: 0, over: 0, tremble: 0.3 });
  s.fill(outline, r, WATER, rand);
  if (solidTo == null) return;
  const fine = s.size / Math.max(s.w, s.h); // PNG pixels per px of the picture
  const v = s.v(WATER);
  for (let Y = 0; Y < s.h * fine; Y++) {
    for (let X = 0; X < s.w * fine; X++) {
      const x = ((X + 0.5) / fine - s.pad) / s.k - cx;
      const y = ((Y + 0.5) / fine - s.pad) / s.k - cy;
      if (Math.hypot(x, y) < radius(Math.atan2(y, x)) + solidTo) s.buf[Y * s.size + X] = v;
    }
  }
}

// The shore round it, in one go, running on a little past where it started.
function shore(s, cx, cy, radius, rand, r) {
  const line = handShape(cx, cy, 0, (th) => radius(th) + 1, rand, { lump: 0.015, over: 0.45, tremble: 0.45 });
  s.draw(line, r, SHORE, rand, { press: 0.3 });
}

// A reed: a stem bending over a little, a cattail on top of some, and a long
// thin leaf off the side of others.
function reed(s, x, y, h, lean, rand, { head = true, r = 1.8 } = {}) {
  const top = [x + lean, y - h];
  s.draw(hand([[x, y], [x + lean * 0.35, y - h * 0.5], top], rand, { bow: 1.2, tremble: 0.25 }), r, GREEN, rand, { to: r * 0.65 });
  if (head) {
    const tall = h * 0.16 + 3;
    // standing up along the top of the stem (rx across it, ry along it)
    s.fill(handLoop(top[0], top[1] + tall * 0.35, r * 1.15, tall * 0.55, Math.atan2(-lean, h), rand, { lump: 0.15, over: 0 }), r * 0.8, FISH, rand);
  } else {
    const side = lean >= 0 ? 1 : -1;
    s.draw(hand([[x, y - h * 0.2], [x + side * h * 0.18, y - h * 0.55], [x + side * h * 0.34, y - h * 0.68]], rand, { bow: 1, tremble: 0.2 }), r * 0.8, GREEN, rand, { to: r * 0.4 });
  }
}

// A flat stone, as seen from a little above.
function stone(s, x, y, rx, rand) {
  s.fill(handLoop(x, y, rx, rx * (0.45 + rand() * 0.15), (rand() - 0.5) * 0.4, rand, { lump: 0.18, over: 0 }), Math.max(1.2, rx * 0.35), STONE, rand);
}

// ---------- the lake ----------

// In px of the drawing, which is sprayed k times its size (see Sheet in
// tools/make-assets.mjs) so it can fill the screen as a frame round the water
// and still have the garden's fine grain. js/lake.js reads the size off the
// picture. Wide and low, about the shape of a camera's picture, so not much of
// that is cut off.
export const LAKE = { w: 420, h: 272, k: 1.5, cx: 210, cy: 146, rx: 186, ry: 104 };

function lake(rand) {
  const { w, h, k, cx, cy, rx, ry } = LAKE;
  const radius = pond(rx, ry, rand);
  const s = new Sheet(w, h, { k, brush: 1.35 });
  const wet = new Sheet(w, h, { k });
  // solid out to the middle of the shore line (shore() draws it at radius + 1)
  water(wet, cx, cy, radius, rand, 3.4, { solidTo: 1 });
  shore(s, cx, cy, radius, rand, 4.6);
  // reeds at both ends and here and there round the back, standing in the shallows
  const clump = (x, y, n, dir, tall = 1) => {
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) - 0.5 : 0;
      const h = (46 + rand() * 30 - Math.abs(u) * 22) * tall;
      reed(s, x + u * 26 + (rand() - 0.5) * 4, y + Math.abs(u) * 10 + (rand() - 0.5) * 3, h, dir * (4 + rand() * 8) + u * 10, rand, { head: rand() < 0.6 });
    }
  };
  clump(40, 188, 5, -1);
  clump(386, 178, 4, 1);
  clump(300, 62, 3, 1);
  clump(96, 72, 2, -1, 0.7);
  // stones along the front, and grass on the bank
  [[146, 258, 12], [176, 265, 8], [262, 260, 13], [92, 236, 8], [338, 240, 10], [228, 266, 6]].forEach(([x, y, r]) =>
    stone(s, x + (rand() - 0.5) * 4, y, r, rand),
  );
  for (const [x, y] of [[118, 254], [216, 268], [364, 228], [60, 70], [150, 36], [404, 120]]) grass(s, x + (rand() - 0.5) * 6, y, 16, rand);
  return { s, wet };
}

// ---------- the path, from the garden ----------

// Stepping stones coming forward, getting bigger and further apart as they
// come near, wiggling one way and the other down off the bottom of the
// screen. The picture is placed so it runs on past the bottom edge from row
// `edge` down (js/places.js keeps the same numbers), and `middle` is the
// column that stands a third of the way across.
export const PATH_SMALL = { w: 100, h: 92, edge: 76, middle: 50 };

function pathSmall(rand) {
  const { w, h, middle } = PATH_SMALL;
  const s = new Sheet(w, h, { brush: 0.95 });
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = 6 + Math.pow(t, 1.3) * (h - 10);
    // right, left, right and back to the middle, the wiggles wider nearer
    const x = middle + Math.cos(2.5 * Math.PI * t) * 19 * (0.45 + 0.55 * t);
    stone(s, x + (rand() - 0.5) * 2, y, 2.4 + t * 10, rand);
  }
  // a little grass along the way
  for (const [x, y, tall] of [[20, 26, 6], [80, 40, 8], [16, 64, 10], [92, 78, 11]]) grass(s, x + (rand() - 0.5) * 4, y, tall, rand);
  return s;
}

// The fish: a fat body, a tail, an eye. Swims to the right.
export const FISH_SMALL = { w: 24, h: 13 };

function fishSmall(rand) {
  const s = new Sheet(FISH_SMALL.w, FISH_SMALL.h, { brush: 0.9 });
  s.fill(handLoop(9.5, 6.5, 8, 4.6, 0, rand, { lump: 0.08, over: 0 }), 1.6, FISH, rand);
  s.fill(hand([[1.5, 6.5], [-3, 1.5], [-3.5, 11.5], [1.5, 6.5]], rand, { bow: 0.4, tremble: 0.2 }), 1.4, FISH, rand);
  s.stamp(14.5, 5, 1, INK, rand);
  return s;
}

if (import.meta.main) {
  const { s, wet } = lake(mulberry32(SEED + 31));
  s.save(fine('lake'));
  wet.save(fine('lake-water'));
  pathSmall(mulberry32(SEED + 32)).save(fine('path-small'));
  fishSmall(mulberry32(SEED + 33)).save(fine('fish-small'));
}
