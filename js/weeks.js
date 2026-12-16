// Three imaginary weeks before this one, so the album's past weeks have
// something in them to show (the garden doesn't record its weeks yet). Each
// is made up from its own week's prompt (js/themes.js): a dozen or more
// example flowers planted through the week, some redrawn by a few people
// before they withered, some left to go, and looked at morning and evening,
// monday to sunday, 14 steps in all, like a timelapse of the garden.
//
// The same week is made up the same every time (it goes by the week's
// number). Its flowers are real flowers (js/flower.js), only never planted:
// the album paints them as they were at each step.

import { ART, DETAIL, artScale } from './config.js';
import { Flower } from './flower.js';
import { weekOf, themeOn, exampleFlowers } from './themes.js';
import { mulberry32 } from './noise.js';
import { settings } from './settings.js';

export const STEPS = 14; // morning and evening, monday to sunday
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const HALF_DAY = 12 * 3600 * 1000;

// "tue evening"
export const stepName = (i) => `${DAYS[i >> 1]} ${i % 2 ? 'evening' : 'morning'}`;

// When step i of the week starting `monday` was: 8 in the morning, 8 at night.
const stepTime = (monday, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + (i >> 1), i % 2 ? 20 : 8).getTime();

const weeks = new Map(); // by number, made up once

// The three weeks before this one, newest first: { index, monday, theme,
// build() }. Their flowers are only made up when build() is first called
// (it resolves to the week, with `flowers`).
export function pastWeeks(now = Date.now()) {
  const here = weekOf(now);
  return [1, 2, 3].map((back) => {
    const index = here.index - back;
    if (!weeks.has(index)) {
      const monday = new Date(here.monday.getFullYear(), here.monday.getMonth(), here.monday.getDate() - 7 * back);
      const week = { index, monday, theme: themeOn(monday), flowers: null, ready: null };
      week.build = () => (week.ready ??= build(week));
      weeks.set(index, week);
    }
    return weeks.get(index);
  });
}

// (a breath between flowers, so the page stays awake while they're made)
const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

async function build(week) {
  const seed = (0x9e3779b1 ^ Math.imul(week.index + 1000, 2654435761)) >>> 0;
  const rand = mulberry32(seed);
  const wanted = 12 + Math.floor(rand() * 7);
  // a few more than planted: some flowers began as another drawing
  const drawings = exampleFlowers(week.theme, wanted + 5, seed);
  await breathe();
  const spare = drawings.splice(Math.max(1, drawings.length - 5));
  const n = drawings.length;

  // planted through the week (the last few days quieter), numbered in order
  const planted = Array.from({ length: n }, () => Math.floor(Math.pow(rand(), 1.25) * 12)).sort((a, b) => a - b);
  const spots = [];
  const flowers = [];
  for (let i = 0; i < n; i++) {
    const p = planted[i];
    // the most open spot of a few tried, like the garden's own (js/garden.js)
    let best = null;
    for (let k = 0, far = -1; k < 14; k++) {
      const at = { nx: 0.07 + rand() * 0.86, ny: 0.08 + rand() * 0.86 };
      const near = spots.reduce((m, s) => Math.min(m, Math.hypot(s.nx - at.nx, (s.ny - at.ny) * 0.7)), Infinity);
      if (near > far) [far, best] = [near, at];
    }
    spots.push(best);

    // how many steps its petals last, and when it was redrawn before they went
    const life = 2 + Math.floor(rand() * 4);
    const tends = [p];
    while (rand() < 0.55) {
      const next = tends[tends.length - 1] + 1 + Math.floor(rand() * (life - 1));
      if (next >= STEPS) break;
      tends.push(next);
    }
    const shown = tends.length - 1;
    const redraws = shown + (shown ? Math.floor(rand() * 3) : 0);
    const people = redraws ? 1 + Math.floor(rand() * Math.min(redraws, 4)) : 0;
    const bornAt = stepTime(week.monday, p) + Math.round((rand() - 0.5) * 5 * 3600 * 1000);

    const { pixels, colors } = drawings[i];
    // half the redrawn ones were first another drawing altogether
    const other = redraws && spare.length && rand() < 0.5 ? spare.shift() : null;
    const first = other || { pixels, colors };
    const flower = new Flower({
      id: `w${week.index}-${i}`,
      ...best,
      seed: Math.floor(rand() * 2 ** 32),
      pixels,
      colors,
      bornAt,
      tendedAt: bornAt,
      first: redraws ? first : null,
      redraws,
      by: Array.from({ length: people }, (_, k) => `demo${k}`),
    });
    const was = other ? new Flower({ id: `${flower.id}-first`, ...best, seed: flower.seed, pixels: other.pixels, colors: other.colors }) : null;

    // [bloom, stem] gone at each step, or null while it isn't there
    const steps = [];
    let last = -1;
    for (let s = 0; s < STEPS; s++) {
      if (s < p) {
        steps.push(null);
        continue;
      }
      const t = tends.filter((x) => x <= s).pop();
      const age = s - t;
      const bloom = Math.min(1, age ? age / life : 0.04 * rand());
      const stem = age > life ? Math.min(1, age - life) : 0;
      const gone = bloom >= 1 && (!flower.stemMask || stem >= 1);
      steps.push(gone ? null : [bloom, stem]);
      if (!gone) last = s;
    }
    // what it looked like before its first redraw, if that was another drawing
    const firstUntil = other ? tends[1] : -1;
    flowers.push({
      no: i + 1,
      flower,
      was,
      firstUntil,
      steps,
      first,
      planted: p,
      redraws,
      people,
      bornAt,
      // how long it was in the garden: until the last time it was seen, and
      // half a day more (or to the week's end)
      lived: Math.max(HALF_DAY / 2, (last >= STEPS - 1 ? stepTime(week.monday, STEPS - 1) + 4 * 3600 * 1000 : stepTime(week.monday, last) + HALF_DAY / 2) - bornAt),
    });
    await breathe();
  }
  week.flowers = flowers;
  return week;
}

// The flower as it is drawn at step `s` (its first drawing until it was redrawn).
export const drawingAt = (d, s) => (d.was && s < d.firstUntil ? d.was : d.flower);

// The garden as it was at step `s`, painted into `canvas`: its ground, the
// week's prompt in the middle, and the flowers there then, the lower ones in
// front, laid out as on a screen of VIEW_W × VIEW_H.
const VIEW_W = 1440;
const VIEW_H = 900;
const ZOOM = 1.35;

export function drawStep(week, s, canvas) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const k = w / VIEW_W;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = settings.background;
  ctx.fillRect(0, 0, w, h);

  // the prompt, written behind the flowers as in the garden
  const hand = getComputedStyle(document.documentElement).getPropertyValue('--hand').trim() || 'sans-serif';
  ctx.save();
  ctx.fillStyle = '#2a2530';
  ctx.globalAlpha = 0.8;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `300 ${Math.max(7, 20 * k * 1.6)}px ${hand}`;
  ctx.fillText(week.theme.prompt, w / 2, h / 2, w * 0.6);
  ctx.restore();

  // (the flowers a little bigger than they stood, so they can be made out)
  const scale = ((artScale(VIEW_W, VIEW_H) * ZOOM) / DETAIL) * k; // per art px of a drawing
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const here = (week.flowers || [])
    .map((d) => ({ d, at: d.steps[s] }))
    .filter(({ at }) => at)
    .sort((a, b) => a.d.flower.ny - b.d.flower.ny);
  for (const { d, at } of here) {
    const f = drawingAt(d, s);
    f.paintGone(at[0], at[1]);
    const x = f.nx * w;
    const y = h * (0.6 + 0.36 * f.ny);
    if (f.stem) ctx.drawImage(f.stem.canvas, x - f.box.cx * scale, y - f.stem.h * scale, ART * scale, f.stem.h * scale);
    ctx.drawImage(f.canvas, x - f.box.cx * scale, y - (f.box.bottom + f.lift) * scale, ART * scale, ART * scale);
  }
}
