// Sprays the things to play with and rest on at the tree (js/hub.js), with the
// same hand and brush as the tree itself (tools/make-assets.mjs), and saves
// them as PNGs in img/:
//
//   cloud-1@2x.png … cloud-5@2x.png   clouds to toss about the sky
//   leaf-1@2x.png … leaf-5@2x.png     leaves to toss, blow about and watch fall
//   mushroom@2x.png                   spots for bees to rest on: a mushroom,
//   log@2x.png                        a log, a sunflower, tulips, and a nest
//   sunflower@2x.png                  on top of the tree,
//   tulips@2x.png
//   nest@2x.png
//   log-sprout@2x.png                 the sprout that comes up out of the log
//   egg@2x.png                        and the eggs in the nest
//
//   node tools/make-hub.mjs        same pictures every time
//   node tools/make-hub.mjs 12     different wobbles
//
// It only writes these, so the other pictures stay as they are. Every
// picture has 8 px of paper all round; the spots js/hub.js counts in are
// these drawings' px plus that 8.

import { Sheet, hand, handLoop, handCloud, fine } from './make-assets.mjs';
import { mulberry32 } from '../js/noise.js';

const SEED = Number(process.argv[2] ?? 2026) >>> 0;
const TAU = Math.PI * 2;

const GREEN = '#16e600';
const LEAFY = '#00e65c';
const SKY = '#00b4ff';
const PAPER = '#ffffff';
const RED = '#ff1744';
const ORANGE = '#ff6a00';
const YELLOW = '#ffd000';

// ---------- clouds ----------

// A scalloped cloud, outlined in sky blue and filled with paper, so it hides
// what it's tossed in front of.
function cloud(rx, ry, rand) {
  const s = new Sheet(rx * 2 + 12, ry * 2 + 12, { brush: 1.1 });
  const cx = rx + 6;
  const cy = ry + 6;
  const outline = handCloud(cx, cy, rx, ry, rand, { depth: 0.16, widths: [0.7, 1.2], tremble: 0.4 });
  s.fill(outline, 3, PAPER, rand);
  s.draw(outline, 2.4, SKY, rand, { press: 0.25 });
  return s;
}

// ---------- leaves ----------

// A leaf the way a child draws one: pointy at both ends, its two sides not
// quite the same, coloured in, with a stalk. Lying along the x axis.
export const LEAF = { w: 26, h: 14 };

function leaf(color, rand) {
  const s = new Sheet(LEAF.w, LEAF.h, { brush: 0.9 });
  const len = 20;
  const x0 = 5;
  const y0 = 7;
  const width = 5 + rand() * 1.5;
  const side = (t, w) => [x0 + len * t, y0 + w * Math.sin(Math.PI * t) * (1 - 0.25 * t)];
  const out = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => side(t, width));
  const back = [0.8, 0.6, 0.4, 0.2].map((t) => side(t, -width * (0.75 + rand() * 0.2)));
  s.fill(hand([...out, ...back], rand, { bow: 0.5, tremble: 0.25 }), 1.5, color, rand);
  s.draw(hand([[x0 + 1, y0], [x0 - 4, y0 + 1.5]], rand, { bow: 0.4, tremble: 0.15 }), 1, color, rand);
  return s;
}

// ---------- spots to rest on ----------

// A toadstool: a red cap with paper-white spots on a pale stalk. It bounces
// from its foot; two bees can sit on top of the cap (seats).
export const MUSHROOM = { w: 44, h: 40, foot: [22, 39], seats: [[13, 9], [31, 9]] };

function mushroom(rand) {
  const s = new Sheet(MUSHROOM.w, MUSHROOM.h, { brush: 1 });
  // the stalk, a little fatter at the bottom, outlined
  const stalk = hand([[16, 38], [17, 28], [18, 20], [26, 20], [27, 28], [29, 38]], rand, { bow: 0.6, tremble: 0.3 });
  s.fill(stalk, 2, PAPER, rand);
  s.draw([...stalk, stalk[0]], 1.4, ORANGE, rand);
  // the cap: a dome, coloured in, and its spots
  const dome = [];
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI + (i / 16) * Math.PI;
    dome.push([22 + Math.cos(a) * 19, 22 + Math.sin(a) * 16]);
  }
  const cap = hand([...dome, [36, 24], [22, 25], [8, 24], dome[0]], rand, { bow: 0.6, tremble: 0.35 });
  s.fill(cap, 2.2, RED, rand);
  for (const [x, y, r] of [[14, 13, 2.6], [25, 10, 3], [33, 17, 2.2], [20, 19, 1.8]]) {
    s.fill(handLoop(x, y, r, r * 0.85, rand() * TAU, rand, { lump: 0.2, over: 0 }), 1, PAPER, rand);
  }
  return s;
}

// A log lying on the ground, its cut end facing us with the rings in it.
// Three bees can sit along the top (seats); the sprout comes up out of it at
// `sprout`.
export const LOG = { w: 78, h: 30, foot: [39, 29], seats: [[15, 7], [31, 5], [47, 5]], sprout: [58, 5] };

function log(rand) {
  const s = new Sheet(LOG.w, LOG.h, { brush: 1 });
  const body = hand([[62, 4], [34, 5], [8, 6], [3, 16], [8, 27], [36, 27], [62, 26]], rand, { bow: 0.8, tremble: 0.35 });
  s.fill(body, 2.4, ORANGE, rand);
  // the cut end
  s.fill(handLoop(64, 15, 9, 11.5, 0, rand, { lump: 0.08, over: 0 }), 2, YELLOW, rand);
  s.draw(handLoop(64, 15, 9, 11.5, 0, rand, { lump: 0.06, over: 0.5 }), 1.4, ORANGE, rand);
  s.draw(handLoop(64, 15, 4.6, 6, 0.3, rand, { lump: 0.15, over: 0.8 }), 1, ORANGE, rand);
  s.stamp(64, 15, 1.1, ORANGE, rand);
  // bark
  for (const [x, y, l] of [[18, 11, 12], [38, 19, 14], [26, 22, 9]]) {
    s.draw(hand([[x, y], [x + l, y + (rand() - 0.5) * 2]], rand, { bow: 0.6, tremble: 0.2 }), 1, YELLOW, rand);
  }
  return s;
}

// The sprout that comes up out of the log while a bee rests there: a stalk
// and two leaves, growing up from its foot.
export const LOG_SPROUT = { w: 24, h: 28, foot: [12, 27] };

function logSprout(rand) {
  const s = new Sheet(LOG_SPROUT.w, LOG_SPROUT.h, { brush: 0.9 });
  s.draw(hand([[12, 27], [11, 18], [12, 8]], rand, { bow: 1, tremble: 0.2 }), 1.4, GREEN, rand, { to: 1 });
  s.fill(handLoop(6, 12, 5.5, 2.6, -0.5, rand, { lump: 0.15, over: 0 }), 1.3, LEAFY, rand);
  s.fill(handLoop(18, 7, 5.5, 2.6, 0.5, rand, { lump: 0.15, over: 0 }), 1.3, LEAFY, rand);
  return s;
}

// A sunflower: a tall stalk with two leaves, and a big head of petals round
// a dark middle. It sways from its foot; one bee sits in the middle (seats).
export const SUNFLOWER = { w: 48, h: 116, foot: [24, 115], seats: [[24, 18]] };

function sunflower(rand) {
  const s = new Sheet(SUNFLOWER.w, SUNFLOWER.h, { brush: 1 });
  s.draw(hand([[24, 115], [23, 80], [25, 50], [24, 30]], rand, { bow: 1.6, tremble: 0.3 }), 2.2, GREEN, rand, { to: 1.6 });
  // two leaves off the stalk
  const blade = (x, y, dir) => {
    const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => [x + dir * 16 * t, y - 6 * t - 4 * Math.sin(Math.PI * t)]);
    const back = [0.75, 0.5, 0.25].map((t) => [x + dir * 16 * t, y - 6 * t + 3 * Math.sin(Math.PI * t)]);
    s.fill(hand([...pts, ...back], rand, { bow: 0.5, tremble: 0.2 }), 1.4, GREEN, rand);
  };
  blade(23, 84, -1);
  blade(25, 64, 1);
  // the petals, round the middle, none quite the same
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand() * 0.2;
    const r = 13 + rand() * 1.5;
    s.fill(handLoop(24 + Math.cos(a) * r, 18 + Math.sin(a) * r, 6, 3.2, a, rand, { lump: 0.15, over: 0 }), 1.5, YELLOW, rand);
  }
  s.fill(handLoop(24, 18, 9, 8.5, 0, rand, { lump: 0.1, over: 0 }), 2, ORANGE, rand);
  return s;
}

// Three tulips, each its own colour and height, their cups a little open.
// They dance from their foot; a bee can sit on each cup (seats).
export const TULIPS = { w: 50, h: 34, foot: [25, 33], seats: [[12, 9], [25, 5], [38, 10]] };

function tulips(rand) {
  const s = new Sheet(TULIPS.w, TULIPS.h, { brush: 0.95 });
  const cup = (x, y, color) => {
    const pts = hand([[x - 5, y - 4], [x - 5.5, y + 2], [x - 2, y + 5.5], [x + 2, y + 5.5], [x + 5.5, y + 2], [x + 5, y - 4], [x + 2.5, y - 1], [x, y - 5], [x - 2.5, y - 1]], rand, { bow: 0.4, tremble: 0.2 });
    s.fill(pts, 1.4, color, rand);
  };
  [[12, 14, RED], [25, 10, '#ff1fb4'], [38, 15, ORANGE]].forEach(([x, y, color]) => {
    s.draw(hand([[25 + (x - 25) * 0.4, 33], [x + (rand() - 0.5) * 2, y + 14], [x, y + 5]], rand, { bow: 0.8, tremble: 0.2 }), 1.2, GREEN, rand, { to: 0.9 });
    cup(x, y, color);
  });
  // a leaf each side
  s.fill(handLoop(17, 27, 7, 2.2, -1.1, rand, { lump: 0.15, over: 0 }), 1.2, GREEN, rand);
  s.fill(handLoop(33, 28, 7, 2.2, 1.1, rand, { lump: 0.15, over: 0 }), 1.2, GREEN, rand);
  return s;
}

// A nest, as it sits on top of the tree: a bowl of twigs, eggs in it (drawn
// apart, so they can wobble, at `eggs`), and two bees can sit on its rim (seats).
export const NEST = { w: 52, h: 26, foot: [26, 24], seats: [[9, 8], [43, 8]], eggs: [[21, 14], [31, 14]] };

function nest(rand) {
  const s = new Sheet(NEST.w, NEST.h, { brush: 1 });
  const bowl = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI;
    bowl.push([26 - Math.cos(a) * 23, 11 + Math.sin(a) * 12]);
  }
  s.fill(hand([...bowl, [44, 10], [26, 12], [8, 10], bowl[0]], rand, { bow: 0.6, tremble: 0.35 }), 2, ORANGE, rand);
  // twigs criss-crossing it, sticking out a bit
  for (let i = 0; i < 6; i++) {
    const y = 12 + rand() * 9;
    const x0 = 2 + rand() * 10;
    s.draw(hand([[x0, y + (rand() - 0.5) * 6], [x0 + 22 + rand() * 18, y + (rand() - 0.5) * 6]], rand, { bow: 1, tremble: 0.3 }), 0.9, YELLOW, rand);
  }
  return s;
}

// An egg, standing on its foot.
export const EGG = { w: 10, h: 13, foot: [5, 12] };

function egg(rand) {
  const s = new Sheet(EGG.w, EGG.h, { brush: 1 });
  s.fill(handLoop(5, 6.5, 4.2, 5.6, 0, rand, { lump: 0.08, over: 0 }), 1.3, SKY, rand);
  return s;
}

if (import.meta.main) {
  // each with dice of its own, so changing one leaves the rest
  [[46, 22], [38, 19], [30, 16], [34, 18], [42, 20]].forEach(([rx, ry], i) => cloud(rx, ry, mulberry32(SEED + 41 + i)).save(fine(`cloud-${i + 1}`)));
  [GREEN, LEAFY, YELLOW, ORANGE, RED].forEach((c, i) => leaf(c, mulberry32(SEED + 51 + i)).save(fine(`leaf-${i + 1}`)));
  mushroom(mulberry32(SEED + 61)).save(fine('mushroom'));
  log(mulberry32(SEED + 62)).save(fine('log'));
  logSprout(mulberry32(SEED + 63)).save(fine('log-sprout'));
  sunflower(mulberry32(SEED + 64)).save(fine('sunflower'));
  tulips(mulberry32(SEED + 65)).save(fine('tulips'));
  nest(mulberry32(SEED + 66)).save(fine('nest'));
  egg(mulberry32(SEED + 67)).save(fine('egg'));
}
