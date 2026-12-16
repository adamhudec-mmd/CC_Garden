// The tree as a place to hang about: somewhere to leave your bee for a
// while, and things to fiddle with meanwhile.
//
//   spots    a mushroom, tulips, a log and a sunflower on the ground round
//            the tree, the swing, and a nest on top of the tree. Stay on one
//            a moment and your bee lands on it and rests there. Each has so
//            many seats, one bee to a seat: when they're all taken, it's full,
//            and your bee stays up. While any bee rests on it (yours or
//            someone else's, js/bees.js), it plays: the mushroom bounces, the
//            tulips dance, a sprout comes up out of the log, the sunflower
//            sways, the eggs in the nest wobble. The swing seats two: one bee
//            on it swings it, two swing it high, the bees going along with it
//            (and a bee landing on it shakes a leaf off the tree). Press one
//            and it plays for a moment.
//   leaves   lying about on the ground, and now and then one comes off the
//            tree and flutters down. Only the bee moves them: flying into
//            one carries it along, and coming past one on the ground fast
//            knocks it up into the air. The cursor itself can't touch them.
//   clouds   up in the sky. Toss them about with the cursor; they bounce off
//            the edges of the screen and drift back to where they were. The
//            bee only nudges them.
//
// It all lives on the tree's canvas (js/tree.js), laid out in px of the
// tree's picture so it fits round the tree on any screen. The pictures are
// sprayed by tools/make-hub.mjs. The leaves and clouds are only this
// browser's to play with; resting bees are seen by everyone at the tree.

import { loadPicture } from './picture.js';
import { settings } from './settings.js';

const PAD = 8; // paper round each of the pictures (tools/make-hub.mjs)
const at = (x, y) => [x + PAD, y + PAD];

// Each spot: where its foot stands, in px of the tree's picture (its ground is
// row 393); and in px of its own picture, its foot and its seats, one bee to
// each (so that's how many it holds). The swing is js/tree.js's to draw.
// (The mushroom, the log and the nest also turn up in fields in the garden,
// js/meadow.js, which stands them wherever its flowers are.)
export const SPOTS = [
  { id: 'mushroom', src: 'img/mushroom@2x.png', stand: [24, 393], foot: at(22, 39), seats: [at(13, 9), at(31, 9)], play: 'bounce' },
  { id: 'tulips', src: 'img/tulips@2x.png', stand: [112, 394], foot: at(25, 33), seats: [at(12, 9), at(25, 5), at(38, 10)], play: 'dance' },
  { id: 'log', src: 'img/log@2x.png', stand: [312, 395], foot: at(39, 29), seats: [at(15, 7), at(31, 5), at(47, 5)], sprout: at(58, 5), play: 'sprout' },
  { id: 'sunflower', src: 'img/sunflower@2x.png', stand: [362, 393], foot: at(24, 115), seats: [at(24, 18)], play: 'sway' },
  { id: 'nest', src: 'img/nest@2x.png', stand: [236, 28], foot: at(26, 24), seats: [at(9, 8), at(43, 8)], eggs: [at(21, 14), at(31, 14)], play: 'wobble' },
  // The swing: two bees sit on its seat, side by side (seats and the stretch
  // to stay on, hitbox, are in px of the swing's own picture, which
  // js/tree.js hangs from the branch). One bee sets it swinging; two, high.
  { id: 'swing', hang: true, seats: [[46, 113], [80, 113]], hitbox: [8, 92, 120, 128], play: 'swing' },
];
export const SPROUT = { src: 'img/log-sprout@2x.png', foot: at(12, 27) };
export const EGG = { src: 'img/egg@2x.png', foot: at(5, 12) };

// Where leaves come off the tree, and the ground they land on, in px of the
// tree's picture.
const CROWN = { x: [70, 330], y: [40, 170] };
const GROUND = 393;

// The clouds' homes, as a share of the screen.
const CLOUDS = [
  { src: 'img/cloud-1@2x.png', home: [0.13, 0.13] },
  { src: 'img/cloud-2@2x.png', home: [0.87, 0.17] },
  { src: 'img/cloud-3@2x.png', home: [0.42, 0.08] },
  { src: 'img/cloud-4@2x.png', home: [0.66, 0.05] },
  { src: 'img/cloud-5@2x.png', home: [0.2, 0.34] },
];
const LEAVES = 9; // how many leaves there are
const LEAF_SRC = [1, 2, 3, 4, 5].map((i) => `img/leaf-${i}@2x.png`);

// How things move, per px of the tree's picture (so the same on any screen):
// leaves fall at G, held back by DRAG, so they come down at about G / DRAG.
const G = 300;
const DRAG = 2.6;
const FLUTTER = 110; // how hard they sway from side to side as they fall
const PUSH = 18; // how quickly a leaf the bee flies into takes on its speed (per s)
const REST_MS = 250; // how long the pointer stays on a spot before the bee lands (passing over doesn't count)
const KICK = 120; // how fast the bee has to be going to knock a leaf off the ground
const POP = 0.6; // and how hard it knocks it up: this much of the bee's speed
const POP_MAX = 900; // however fast the bee was going
const FALL_EVERY = [5, 9]; // s between leaves coming off the tree
const THROW_MS = 90; // the pointer's speed when letting go is taken over this long

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (from, to, k) => from + (to - from) * Math.min(1, k);

// ---------- spots to rest on ----------

export class Spot {
  // pic: its picture (none for the swing) · parts: { sprout, egg } pictures
  constructor(def, pic, parts) {
    Object.assign(this, def);
    this.pic = pic;
    this.parts = parts;
    this.amount = 0; // how much it's playing, 0 … 1
    this.poked = 0; // a press makes it play for a moment
    this.phase = Math.random() * 10;
  }

  layout(tree, s) {
    this.s = s;
    this.tree = tree;
    if (this.hang) return; // the swing: put where it's got to every frame (Hub.update)
    this.placeAt({ x: tree.x + this.stand[0] * s, y: tree.y + this.stand[1] * s }, s);
  }

  // Stand it with its foot at F (on screen), s screen px to each of its px.
  placeAt(F, s) {
    this.s = s;
    this.F = F;
    this.rect = { x: F.x - this.foot[0] * s, y: F.y - this.foot[1] * s, w: this.pic.w * s, h: this.pic.h * s };
  }

  hit(px, py) {
    const r = this.rect;
    return !!r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  }

  update(dt, busy, still) {
    this.poked = Math.max(0, this.poked - dt / 1.2);
    const want = Math.max(busy ? 1 : 0, this.poked);
    // quick to start, slower to settle down, like the swing being pushed
    this.amount = ease(this.amount, want, dt * (want > this.amount ? 5 : 1.4));
    this.phase += dt * (still ? 0 : 1);
  }

  // How it's bent right now: a shear and a squash about its foot (the sprout
  // and the eggs have their own say, in draw; the swing swings in Hub.update).
  get pose() {
    const { amount: a, phase: p } = this;
    if (this.play === 'sway') return { shear: Math.sin(p * 2.6) * 0.13 * a + Math.sin(p * 0.9) * 0.012, sx: 1, sy: 1 };
    if (this.play === 'dance') return { shear: Math.sin(p * 5.5) * 0.11 * a + Math.sin(p * 1.1) * 0.01, sx: 1, sy: 1 };
    if (this.play === 'bounce') {
      const k = 1 - 0.17 * a * Math.abs(Math.sin(p * 6.5));
      return { shear: 0, sx: 1 + (1 - k) * 0.7, sy: k };
    }
    return { shear: 0, sx: 1, sy: 1 };
  }

  // Where the bee on seat `i` sits, on screen, going along as it moves.
  seatAt(i) {
    const { s } = this;
    const [x, y] = this.seats[i];
    if (this.hang) return this.hung?.(x, y) ?? null; // (null before it's first hung)
    const { shear, sx, sy } = this.pose;
    const lx = (x - this.foot[0]) * s * sx;
    const ly = (y - this.foot[1]) * s * sy;
    return { x: this.F.x + lx + shear * ly, y: this.F.y + ly };
  }

  draw(ctx) {
    if (this.hang) return; // the swing is drawn with the tree (js/tree.js)
    const { s, F, pic, amount: a, phase: p } = this;
    const pose = this.pose;
    ctx.save();
    ctx.translate(F.x, F.y);
    ctx.transform(pose.sx, 0, pose.shear * pose.sy, pose.sy, 0, 0);
    ctx.drawImage(pic.canvas, Math.round(-this.foot[0] * s), Math.round(-this.foot[1] * s), pic.w * s, pic.h * s);
    ctx.restore();
    // a part of it stood at (x, y) of its picture, by its foot, bent by `m`
    const part = (pic, [x, y], foot, m) => {
      ctx.save();
      ctx.translate(F.x + (x - this.foot[0]) * s, F.y + (y - this.foot[1]) * s);
      ctx.transform(...m);
      ctx.drawImage(pic.canvas, Math.round(-foot[0] * s), Math.round(-foot[1] * s), pic.w * s, pic.h * s);
      ctx.restore();
    };
    // the sprout comes up out of the log, swaying a little
    if (this.sprout && a >= 0.02) part(this.parts.sprout, this.sprout, SPROUT.foot, [1, 0, Math.sin(p * 2.2) * 0.1 * a, a, 0, 0]);
    // the eggs wobble in the nest, each its own way
    this.eggs?.forEach((at, i) => {
      const r = Math.sin(p * 9 + i * 2.1) * 0.35 * a;
      part(this.parts.egg, at, EGG.foot, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]);
    });
  }
}

// ---------- the playground ----------

export class Hub {
  // canvas: the tree's · bee: our own (js/bee.js) · others(): other people's
  // bees resting here, [{ spot, at, key }] (js/bees.js) · active(): whether
  // anything can be touched · still(): whether to keep movement down
  constructor(canvas, { bee, others, active, still }) {
    Object.assign(this, { canvas, bee, others, active, still });
    this.resting = null; // the spot our bee's resting on, and since when (Date.now)
    this.restAt = 0;
    this.over = null; // the spot the pointer's on, and since when
    this.overAt = 0;
    this.full = null; // a spot our bee couldn't land on: it waits till the pointer's been off it
    this.seating = new Map(); // spot id → the bees on it, in order (see #seat)
    // ours, to tell it from the others when two sit down at the same moment
    this.key = Math.random().toString(36).slice(2, 10);
    this.swingSat = 0; // how many sat on the swing, last we looked
    this.swingClock = 0;
    this.swingPush = 0; // how hard the bees on it swing it: 0 none … 2 two bees
    this.sway = 0; // how far over it is right now (a shear, js/tree.js draws it so)
    this.held = null; // the cloud in hand: { body, id, dx, dy, samples }
    this.nextFall = rnd(...FALL_EVERY);
    this.fresh = true; // set everything out afresh at the next layout
    this.#bind();
  }

  async load() {
    const [spots, sprout, egg, clouds, leaves] = await Promise.all([
      Promise.all(SPOTS.map((d) => d.src && loadPicture(d.src))),
      loadPicture(SPROUT.src),
      loadPicture(EGG.src),
      Promise.all(CLOUDS.map((c) => loadPicture(c.src))),
      Promise.all(LEAF_SRC.map((src) => loadPicture(src))),
    ]);
    this.spots = SPOTS.map((d, i) => new Spot(d, spots[i], { sprout, egg }));
    this.byId = new Map(this.spots.map((s) => [s.id, s]));
    this.clouds = CLOUDS.map((c, i) => ({ kind: 'cloud', pic: clouds[i], home: c.home, x: 0, y: 0, vx: 0, vy: 0, bob: Math.random() * 10 }));
    this.leaves = Array.from({ length: LEAVES }, (_, i) => ({
      kind: 'leaf',
      pic: leaves[i % leaves.length],
      x: 0, y: 0, vx: 0, vy: 0, angle: 0, spin: 0,
      phase: Math.random() * 10,
      flutter: rnd(2.2, 3.4),
      depth: rnd(0, 14), // how far in front of the tree's ground line it lies
      rest: rnd(-0.35, 0.35), // which way it lies once it's down
      lying: true,
      since: 0,
    }));
    this.pictures = [...spots.filter(Boolean), sprout, egg, ...clouds, ...leaves];
  }

  // A fresh start whenever you arrive: clouds at home, leaves scattered on the
  // ground and a few coming off the tree.
  arrive() {
    this.fresh = true;
  }

  // Gone: our bee gets up and nothing's held.
  leave() {
    this.held = null;
    this.#over(null);
    this.canvas.parentElement.classList.remove('over-toy', 'holding');
  }

  layout(w, h, s, tree) {
    const first = !this.w;
    const sx = first ? 1 : w / this.w;
    Object.assign(this, { w, h, s, tree });
    this.ground = tree.y + GROUND * s;
    for (const spot of this.spots) spot.layout(tree, s);
    if (this.fresh) return this.#setOut();
    // the screen changed size: everything keeps its place across it
    for (const b of [...this.clouds, ...this.leaves]) b.x *= sx;
    for (const l of this.leaves) if (l.lying) l.y = this.#floor(l);
  }

  #setOut() {
    this.fresh = false;
    const { w, h } = this;
    for (const c of this.clouds) Object.assign(c, { x: c.home[0] * w, y: c.home[1] * h, vx: 0, vy: 0 });
    this.leaves.forEach((l, i) => {
      if (i < 3) return this.#drop(l, rnd(0, 0.6));
      l.x = rnd(0.06, 0.94) * w;
      l.y = this.#floor(l);
      Object.assign(l, { vx: 0, vy: 0, angle: l.rest, spin: 0, lying: true, since: Math.random() });
    });
  }

  #floor(l) {
    return Math.min(this.h - 6, this.ground + l.depth * this.s);
  }

  // A leaf comes off the tree, somewhere in its crown (`low`: that far down
  // its fall already).
  #drop(l, low = 0) {
    const { tree, s } = this;
    const x = tree.x + rnd(...CROWN.x) * s;
    const y = tree.y + rnd(...CROWN.y) * s;
    Object.assign(l, { x, y: y + low * (this.ground - y), vx: rnd(-20, 20) * s, vy: 0, spin: rnd(-1, 1), lying: false });
  }

  // ---------- the pointer ----------

  #bind() {
    const root = this.canvas.parentElement;
    const pos = (e) => ({ x: e.clientX, y: e.clientY, t: e.timeStamp });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active() || !this.spots) return;
      const p = pos(e);
      const body = this.#cloudAt(p.x, p.y);
      if (body) {
        this.held = { body, id: e.pointerId, dx: body.x - p.x, dy: body.y - p.y, samples: [p] };
        try {
          this.canvas.setPointerCapture(e.pointerId); // keep it in hand off the canvas too
        } catch {
          /* a pointer that can't be captured still drags while it's over the canvas */
        }
        root.classList.add('holding');
        e.preventDefault();
        return;
      }
      // pressing a spot makes it play for a moment (on a touch screen, that's
      // the only way: there's no hovering)
      const spot = this.spots.find((s) => s.hit(p.x, p.y));
      if (spot) spot.poked = 1;
    });

    root.addEventListener('pointermove', (e) => {
      if (!this.active() || !this.spots) return;
      const p = pos(e);
      const { held } = this;
      if (held && e.pointerId === held.id) {
        held.body.x = p.x + held.dx;
        held.body.y = p.y + held.dy;
        held.samples.push(p);
        while (held.samples.length > 2 && p.t - held.samples[0].t > THROW_MS) held.samples.shift();
        return;
      }
      if (e.pointerType !== 'touch') {
        // resting: stay on a spot a moment and the bee lands on it (see update)
        this.#over(e.target === this.canvas ? this.spots.find((s) => s.hit(p.x, p.y)) || null : null);
        root.classList.toggle('over-toy', e.target === this.canvas && !!this.#cloudAt(p.x, p.y));
      }
    });

    const letGo = (e) => {
      const { held } = this;
      if (!held || e.pointerId !== held.id) return;
      const a = held.samples[0];
      const b = held.samples[held.samples.length - 1];
      const dt = Math.max(16, b.t - a.t) / 1000;
      const max = 2600 * this.s;
      held.body.vx = clamp((b.x - a.x) / dt, -max, max);
      held.body.vy = clamp((b.y - a.y) / dt, -max, max);
      this.held = null;
      root.classList.remove('holding');
    };
    this.canvas.addEventListener('pointerup', letGo);
    this.canvas.addEventListener('pointercancel', letGo);
    root.addEventListener('pointerleave', () => this.#over(null));
  }

  // The cloud under the pointer, the one on top first.
  #cloudAt(x, y) {
    const { s } = this;
    for (const c of [...this.clouds].reverse()) {
      const rx = c.pic.w * s * 0.42;
      const ry = c.pic.h * s * 0.38;
      if (((x - c.x) / rx) ** 2 + ((y - c.y) / ry) ** 2 <= 1) return c;
    }
    return null;
  }

  // Our bee pushes what it flies into: a leaf it meets is carried along at its
  // speed, and one lying on the ground is knocked up into the air if the bee
  // comes past fast enough. Clouds, big and light, are only nudged. A bee
  // that's resting, or not on screen, pushes nothing.
  #buzz(dt) {
    const { bee, s } = this;
    if (!bee?.at || bee.perch || !bee.el.classList.contains('shown')) return;
    const { x, y } = bee.at;
    const { x: vx, y: vy } = bee.vel;
    const speed = Math.hypot(vx, vy);
    if (speed < 20) return;
    const reach = settings.beeSize * 0.6 + 12 * s; // round the bee's middle
    const max = 1400 * s;
    for (const b of [...this.leaves, ...this.clouds]) {
      if (b === this.held?.body || b.popped > 0) continue;
      const cloud = b.kind === 'cloud';
      const r = cloud ? Math.max(b.pic.w, b.pic.h) * s * 0.4 : reach;
      const d = Math.hypot(x - b.x, y - b.y);
      if (d >= r) continue;
      const k = Math.min(1, (1 - d / r) * PUSH * (cloud ? 0.08 : 1) * dt);
      if (!cloud && b.lying) {
        if (speed > KICK * s) {
          // flown into fast, it pops up off the ground, once, and off the way the bee was going
          const pop = Math.min(speed, POP_MAX * s) * POP * (1 - (d / r) * 0.5);
          b.vx = clamp(vx * 0.6, -max, max);
          b.vy = -pop;
          b.spin = Math.sign(vx || 1) * rnd(4, 9);
          b.lying = false;
          b.popped = 0.3; // s it flies free, before the bee going past can carry it along

        } else {
          // flown into slowly, it's only nudged along the ground
          b.vx = clamp(b.vx + (vx - b.vx) * k, -max, max);
        }
        continue;
      }
      // in the air (and clouds): carried along at the bee's speed
      b.vx = clamp(b.vx + (vx - b.vx) * k, -max, max);
      b.vy = clamp(b.vy + (vy - b.vy) * k, -max, max);
      if (!cloud) b.spin += Math.sign(vx || 1) * speed * k * 0.01;
    }
  }

  // The pointer's on `spot` now (or none). Moving off one, the bee gets up at
  // once; it lands once the pointer's stayed on one a moment (update).
  #over(spot) {
    if (spot === this.over) return;
    this.over = spot;
    this.overAt = performance.now();
    this.full = null;
    if (spot?.id !== this.resting) this.#rest(null);
  }

  // Our bee rests on `spot` (or gets up, with null).
  #rest(spot) {
    const id = spot?.id ?? null;
    if (id === this.resting) return;
    this.resting = id;
    this.restAt = Date.now();
    if (!id) {
      this.bee.perch = null;
      this.bee.rest = null;
    }
  }

  // Who sits where. Every bee resting at the tree, ours and other people's,
  // in the order they sat down (or, sat down at the very same moment, by the
  // key each garden makes up for its bee), so every garden agrees who has
  // which seat. A spot holds as many bees as it has seats; a bee past that
  // doesn't get one.
  #seat() {
    const by = new Map(this.spots.map((s) => [s.id, []]));
    for (const o of this.others()) by.get(o.spot)?.push(o);
    if (this.resting) by.get(this.resting).push({ spot: this.resting, at: this.restAt, key: this.key });
    for (const [id, list] of by) {
      list.sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      list.length = Math.min(list.length, this.byId.get(id).seats.length);
    }
    this.seating = by;
  }

  // Where the bee with `key` resting on the spot called `id` sits, on screen,
  // or null if it hasn't got a seat there (for js/bees.js).
  seatOf(id, key) {
    const spot = this.byId?.get(id);
    const i = this.seating.get(id)?.findIndex((b) => b.key === key) ?? -1;
    return spot && i >= 0 ? spot.seatAt(i) : null;
  }

  // The swing hangs from `pivot` (on screen) by its knots, `knot` px down its
  // picture (js/tree.js). Where a point of its picture is on screen right now,
  // as it swings.
  hangSwing(pivot, knot) {
    this.swingHang = { pivot, knot };
  }

  #onSwing(x, y) {
    const { pivot, knot } = this.swingHang;
    const lx = x * this.s;
    const ly = (y - knot) * this.s;
    return { x: pivot.x + lx + this.sway * ly, y: pivot.y + ly };
  }

  // The swing goes gently to and fro by itself; with a bee on it, more; with
  // two, high. Its seat and the bees on it go along.
  #swing(dt, still) {
    const spot = this.byId.get('swing');
    const on = this.seating.get('swing')?.length ?? 0;
    this.swingPush = ease(this.swingPush, on, dt * (on > this.swingPush ? 1.4 : 0.7));
    this.swingClock += dt;
    const t = this.swingClock;
    this.sway = still ? 0 : Math.sin(t * 1.25) * (0.045 + 0.07 * this.swingPush) + Math.sin(t * 2.7) * 0.006;
    if (!this.swingHang) return;
    spot.hung = (x, y) => this.#onSwing(x, y);
    const [x0, y0, x1, y1] = spot.hitbox;
    const corners = [this.#onSwing(x0, y0), this.#onSwing(x1, y0), this.#onSwing(x0, y1), this.#onSwing(x1, y1)];
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    spot.rect = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }

  // ---------- every frame ----------

  update(dt) {
    if (this.fresh) this.#setOut();
    const { s, w, h } = this;
    const still = this.still();
    this.#swing(dt, still);

    // the pointer's stayed on a spot a moment: our bee lands on it, if there's
    // a seat free (if not, it stays up till the pointer's tried somewhere else)
    const want = this.over;
    if (want && !this.resting && want !== this.full && performance.now() - this.overAt >= REST_MS) {
      const taken = this.others().filter((o) => o.spot === want.id).length;
      if (taken < want.seats.length) this.#rest(want);
      else this.full = want;
    }
    this.#seat();
    // sat down at the same moment as someone else on the last seat, and came
    // second by the seating order: up again
    if (this.resting && !this.seating.get(this.resting).some((b) => b.key === this.key)) {
      this.full = this.byId.get(this.resting);
      this.#rest(null);
    }

    for (const spot of this.spots) spot.update(dt, this.seating.get(spot.id).length > 0, still);

    // a bee landing on the swing shakes a leaf off the tree
    const onSwing = this.seating.get('swing').length;
    if (onSwing > this.swingSat && !still) {
      const leaf = this.leaves.filter((l) => l.lying).sort((a, b) => b.since - a.since)[0];
      if (leaf) this.#drop(leaf);
    }
    this.swingSat = onSwing;

    // our bee, sitting on its seat as it moves; a little above the very top,
    // so it sits on it rather than in it
    const seat = this.resting && this.seatOf(this.resting, this.key);
    if (seat) {
      this.bee.perch = { x: seat.x, y: seat.y - settings.beeSize * 0.3 };
      Object.assign(this.bee, { rest: this.resting, restAt: this.restAt, restKey: this.key });
    }

    // clouds drift back home, bobbing, bouncing off the edges
    for (const c of this.clouds) {
      if (c === this.held?.body) continue;
      const hx = c.home[0] * w;
      const hy = c.home[1] * h;
      c.vx += ((hx - c.x) * 0.35 - c.vx * 0.9) * dt;
      c.vy += ((hy - c.y) * 0.9 - c.vy * 1.2) * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      const rx = c.pic.w * s * 0.3;
      const ry = c.pic.h * s * 0.3;
      if (c.x < rx) [c.x, c.vx] = [rx, Math.abs(c.vx) * 0.55];
      if (c.x > w - rx) [c.x, c.vx] = [w - rx, -Math.abs(c.vx) * 0.55];
      if (c.y < ry) [c.y, c.vy] = [ry, Math.abs(c.vy) * 0.55];
      if (c.y > h - ry) [c.y, c.vy] = [h - ry, -Math.abs(c.vy) * 0.55];
    }

    // our bee pushes about what it flies into
    if (this.active()) this.#buzz(dt);

    // leaves fall, fluttering, and lie where they land
    for (const l of this.leaves) {
      l.popped = Math.max(0, (l.popped || 0) - dt);
      if (l.lying) {
        l.since += dt;
        l.vx *= Math.exp(-6 * dt);
        l.x += l.vx * dt;
        l.angle = ease(l.angle, l.rest, dt * 8);
      } else {
        l.phase += dt * l.flutter;
        l.vx += (Math.sin(l.phase) * FLUTTER * s - l.vx * DRAG) * dt;
        l.vy += (G * s - l.vy * DRAG) * dt;
        l.x += l.vx * dt;
        l.y += l.vy * dt;
        l.spin *= Math.exp(-1.5 * dt);
        l.angle += l.spin * dt;
        l.angle = ease(l.angle, Math.sin(l.phase) * 0.55 + l.vx * 0.0015, dt * 3);
        const floor = this.#floor(l);
        if (l.y >= floor) {
          l.y = floor;
          if (l.vy > 90 * s) l.vy *= -0.25;
          else Object.assign(l, { vy: 0, lying: true, since: 0 });
        }
        if (l.y < 6) [l.y, l.vy] = [6, Math.abs(l.vy) * 0.3];
      }
      if (l.x < 8) [l.x, l.vx] = [8, Math.abs(l.vx) * 0.5];
      if (l.x > w - 8) [l.x, l.vx] = [w - 8, -Math.abs(l.vx) * 0.5];
    }

    // now and then a leaf comes off the tree: the one that's lain longest
    this.nextFall -= dt;
    if (this.nextFall <= 0 && !still) {
      this.nextFall = rnd(...FALL_EVERY);
      const falling = this.leaves.filter((l) => !l.lying).length;
      const oldest = this.leaves.filter((l) => l.lying).sort((a, b) => b.since - a.since)[0];
      if (falling < 3 && oldest) this.#drop(oldest);
    }
  }

  // The spots stand on the ground, behind the swing.
  drawSpots(ctx) {
    for (const spot of this.spots) spot.draw(ctx);
  }

  // The leaves and clouds go over everything.
  drawToys(ctx, t) {
    const { s } = this;
    for (const l of this.leaves) {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.angle);
      ctx.drawImage(l.pic.canvas, Math.round((-l.pic.w * s) / 2), Math.round((-l.pic.h * s) / 2), l.pic.w * s, l.pic.h * s);
      ctx.restore();
    }
    for (const c of this.clouds) {
      const bob = this.still() ? 0 : Math.sin(t * 0.6 + c.bob) * 3 * s;
      ctx.drawImage(c.pic.canvas, Math.round(c.x - (c.pic.w * s) / 2), Math.round(c.y + bob - (c.pic.h * s) / 2), c.pic.w * s, c.pic.h * s);
    }
  }
}
