// The garden as a place to hang about, like the tree (js/hub.js), only made by
// the flowers people draw.
//
//   resting   stay on a drawn flower a moment and your bee lands on it and
//             rests there: three seats along the top of its bloom, one bee to
//             each, so a flower holds three bees at most. Move off it and the
//             bee gets up. A flower with bees on it sways about more, and one
//             being carried off takes its bees along.
//   fields    five or more flowers close together, every one of them still
//             at least 40% a flower (withered no further than that), make a
//             field: grass comes up between their stems, and two things turn
//             up among them. Clumps take turns at what they get: a mushroom
//             and a log, then a log and a watering can, then a mushroom and a
//             frog, then round again. A new clump gets the next set that no
//             other clump in the garden has right now, so no two have the same
//             till there are more clumps than sets. A clump of seven or more
//             gets a nest as well.
//             Bees rest on them and they play while they do (the mushroom
//             bounces, the log sprouts, the eggs wobble, the frog hops, the
//             watering can tips and pours); press one and it plays for a
//             moment. Once fewer than five of the flowers are close and fresh
//             enough (they wither, or someone pulls one away), the field
//             withers away again, grain by grain, the way everything here
//             comes and goes.
//
// Resting bees are everyone's: js/bees.js sends where ours rests (a flower as
// 'f:' and its id, a field's mushroom, log and so on as 'p:', the field and
// which) and seats other people's on the same seat of the same spot here.
// The fields come out the same in every garden: they follow from where the
// shared flowers stand and how withered they are, with closeness measured on
// one reference screen, so a phone and a big screen agree on which flowers
// are close. Which set of things each clump has is kept in the shared garden
// too (js/shared.js), by whoever sees it form first.

import { ART, DETAIL } from './config.js';
import { loadPicture, Picture } from './picture.js';
import { settings } from './settings.js';
import { mulberry32 } from './noise.js';
import { Sheet, hand } from './hand.js';
import { Spot, SPOTS, SPROUT, EGG } from './hub.js';

const FIELD_MIN = 5; // flowers it takes to make a field
const FRESH = 0.4; // how much of a flower has to be left for it to count
const FLOWER_SEATS = 3; // bees a drawn flower holds
// Closeness is measured as if on this screen: its width, and the height of
// its strip of ground (js/garden.js plants in 36% of the height). Flowers
// whose feet are nearer than LINK on it are close.
const REF = { w: 1440, ground: 0.36 * 900 };
const LINK = 175;
const LOOK_S = 0.25; // how often the fields are looked for again
const GROW_S = 1.3; // a field's things grow in over this long
const FADE_S = 1.6; // and wither away over this long
const REST_MS = 250; // the pointer stays on a spot this long before the bee lands
const GRASS = '#16e600'; // the fence's and the tree's green
const PROP_GAP = 62; // px (of the garden's layout) props keep apart
const END = 0.045; // how far past its outermost flowers a clump's things can stand (share of the width)

// What a field can have to rest on and play with. The mushroom, the log and
// the nest are the tree's (js/hub.js); the frog and the watering can are the
// fields' own, sprayed by tools/make-hub.mjs, given here in px of their
// pictures, which have 8 px of paper all round.
const at = (x, y) => [x + 8, y + 8];
const KINDS = {
  ...Object.fromEntries(['mushroom', 'log', 'nest'].map((id) => [id, SPOTS.find((d) => d.id === id)])),
  frog: { id: 'frog', src: 'img/frog@2x.png', foot: at(23, 35), seats: [at(13, 4), at(33, 4)], play: 'hop' },
  can: { id: 'can', src: 'img/watering-can@2x.png', foot: at(24, 41), pivot: at(40, 41), seats: [at(18, 6), at(30, 6)], spout: at(56, 12), play: 'pour' },
};
const DROP = { src: 'img/drop@2x.png' };
// The sets of things the clumps take turns at (see #turn). One of BIG flowers
// or more gets a nest as well.
const LEVELS = [
  ['mushroom', 'log'],
  ['log', 'can'],
  ['mushroom', 'frog'],
];
const BIG = 7;
const KEEP_CLUMPS_MS = 3 * 24 * 3600 * 1000; // a clump's turn is forgotten this long after it formed

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const copy = (pic) => new Picture(pic.pixels, pic.pw, pic.ph, pic.colors, pic.fine);

function hashText(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------- seats along a flower's bloom ----------

// Three places along the top of a drawing's bloom (its middle, then left and
// right of it), in the drawing's px: the same drawing, the same seats, in
// every garden. The edge is taken where the spray is solid, not at a stray
// grain flying above it.
const seatsOf = new WeakMap();
function flowerSeats(f) {
  let seats = seatsOf.get(f.pixels);
  if (seats) return seats;
  const px = f.pixels;
  const mask = f.stemMask;
  const bloom = (x, y) => x >= 0 && x < ART && y >= 0 && y < ART && px[y * ART + x] && !(mask && mask[y * ART + x]);
  const top = new Int16Array(ART).fill(-1);
  let x0 = ART;
  let x1 = -1;
  for (let x = 0; x < ART; x++) {
    for (let y = 0; y < ART - 2; y++) {
      let n = 0;
      for (let dy = 0; dy < 3; dy++) for (let dx = -1; dx <= 1; dx++) if (bloom(x + dx, y + dy)) n++;
      if (n >= 4 && bloom(x, y + 1)) {
        top[x] = y;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        break;
      }
    }
  }
  seats = [0.5, 0.14, 0.86].map((k) => {
    const want = Math.round(x0 + k * (x1 - x0));
    for (let d = 0; x1 >= 0 && d <= 10 * DETAIL; d++) {
      for (const x of [want - d, want + d]) if (x >= 0 && x < ART && top[x] >= 0) return [x + 0.5, top[x]];
    }
    return [f.box.cx, f.box.minY];
  });
  seatsOf.set(f.pixels, seats);
  return seats;
}

// ---------- the things in a field ----------

// Something in a field to rest on, as at the tree (js/hub.js), with the
// fields' own ways of playing too: the frog hops (and the bees on it go up
// with it), the watering can tips forward on the front of its foot and pours
// from its rose.
class FieldSpot extends Spot {
  get own() {
    return this.play === 'hop' || this.play === 'pour';
  }

  get pose() {
    const { amount: a, phase: p } = this;
    if (this.play === 'hop') {
      const s = Math.sin(p * 5.2);
      const up = Math.max(0, s); // in the air
      const down = Math.max(0, -s); // crouched for the next hop
      return { shear: 0, sx: 1 + 0.1 * a * down - 0.04 * a * up, sy: 1 - 0.14 * a * down + 0.06 * a * up, lift: 11 * a * up, rot: 0 };
    }
    if (this.play === 'pour') return { shear: 0, sx: 1, sy: 1, lift: 0, rot: 0.36 * a };
    return { lift: 0, rot: 0, ...super.pose };
  }

  // A point of its picture (in its px) on screen, as it's posed right now.
  #at([x, y]) {
    const { s, F } = this;
    const { sx, sy, lift, rot } = this.pose;
    let lx = (x - this.foot[0]) * s * sx;
    let ly = (y - this.foot[1]) * s * sy;
    if (rot) {
      const px = (this.pivot[0] - this.foot[0]) * s;
      const py = (this.pivot[1] - this.foot[1]) * s;
      const [c, n] = [Math.cos(rot), Math.sin(rot)];
      [lx, ly] = [px + (lx - px) * c - (ly - py) * n, py + (lx - px) * n + (ly - py) * c];
    }
    return { x: F.x + lx, y: F.y + ly - lift * s };
  }

  seatAt(i) {
    return this.own ? this.#at(this.seats[i]) : super.seatAt(i);
  }

  draw(ctx) {
    if (!this.own) return super.draw(ctx);
    const { s, F, pic, amount: a, phase: p } = this;
    const { sx, sy, lift, rot } = this.pose;
    ctx.save();
    ctx.translate(F.x, F.y - lift * s);
    if (rot) {
      const px = (this.pivot[0] - this.foot[0]) * s;
      const py = (this.pivot[1] - this.foot[1]) * s;
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.translate(-px, -py);
    }
    ctx.scale(sx, sy);
    ctx.drawImage(pic.canvas, Math.round(-this.foot[0] * s), Math.round(-this.foot[1] * s), pic.w * s, pic.h * s);
    ctx.restore();
    // pouring: drops thrown out of the rose one after another, in a little
    // arc down to the ground in front of the can, each a bit its own way
    if (this.play === 'pour' && a > 0.3) {
      const tip = this.#at(this.spout);
      const drop = this.parts.drop;
      const fall = Math.max(10 * s, F.y + 2 * s - tip.y);
      for (let i = 0; i < 5; i++) {
        const u = (p * 1.1 + i / 5) % 1;
        const x = tip.x + u * (14 + (i % 3) * 5) * s;
        const y = tip.y - u * (1 - u) * 10 * s + u * u * fall;
        ctx.drawImage(drop.canvas, Math.round(x - (drop.w * s) / 2), Math.round(y - (drop.h * s) / 2), drop.w * s, drop.h * s);
      }
    }
  }
}

// Which turn each clump has had, when there's no shared garden to keep it
// in: this browser's own, the same way round as the shared one (js/shared.js's
// keyed records).
function localClumps() {
  const KEY = 'grain-garden/clumps-v2';
  let data = {};
  try {
    data = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    /* none kept yet, or it can't be read */
  }
  const keep = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* storage full or blocked: counted for this visit only */
    }
  };
  return {
    get: () => data,
    claim(id, make) {
      if (data[id]) return;
      data[id] = make(data);
      keep();
    },
    put(record) {
      data[record.id] = record;
      keep();
    },
    remove(id) {
      delete data[id];
      keep();
    },
  };
}

// ---------- a field's grass ----------

// A tuft of grass about `tall` px high, its blades fanning out of one spot,
// sprayed two grains to the px like the mushroom and the log.
function sprayTuft(seed, tall) {
  const rand = mulberry32(seed);
  const F = 2;
  const n = 3 + Math.floor(rand() * 3);
  const spread = 0.9 + rand() * 0.5;
  const pad = 4;
  const w = Math.ceil(2 * tall * Math.sin(spread / 2) + 2 * pad + 4);
  const h = Math.ceil(tall + pad + 3);
  const sheet = new Sheet(w * F, h * F);
  const [fx, fy] = [w / 2, h - 2];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const a = (u - 0.5) * spread + (rand() - 0.5) * 0.25;
    const len = tall * (0.55 + 0.45 * Math.sin(Math.PI * u) + (rand() - 0.5) * 0.2);
    const bx = fx + (u - 0.5) * 3;
    const pts = [
      [bx, fy + 1],
      [bx + Math.sin(a) * len * 0.5 + (rand() - 0.5) * 1.5, fy - Math.cos(a) * len * 0.5],
      [bx + Math.sin(a * 1.2) * len, fy - Math.cos(a * 1.2) * len],
    ];
    sheet.draw(hand(pts.map(([x, y]) => [x * F, y * F]), rand, { bow: 0.8 * F, tremble: 0.2 * F }), 1.2 * F, GRASS, rand, { to: 0.7 * F, press: 0.15 });
  }
  return { pic: sheet.picture(F), foot: [fx, fy] };
}

// ---------- the meadow ----------

export class Meadow {
  // garden: js/garden.js · bee: our own (js/bee.js) · others(): other
  // people's bees resting in the garden, [{ spot, at, key }] (js/bees.js) ·
  // still(): whether to keep movement down
  constructor({ garden, bee, others, still }) {
    Object.assign(this, { garden, bee, others, still });
    this.fields = new Map(); // id → field
    this.lookIn = 0;
    this.spots = new Map(); // everything to rest on right now, by name
    this.seating = new Map(); // spot name → the bees on it, in order (see #seat)
    this.resting = null; // the spot our bee rests on, and since when (Date.now)
    this.restAt = 0;
    this.over = null; // the spot the pointer's on, and since when
    this.overAt = 0;
    this.full = null; // a spot our bee couldn't land on: it waits till the pointer's been off it
    this.key = Math.random().toString(36).slice(2, 10); // ours, among everyone resting here
    this.clumps = localClumps(); // which clump each field is, till there's a shared garden
  }

  async load() {
    const ids = Object.keys(KINDS);
    const [pics, sprout, egg, drop] = await Promise.all([
      Promise.all(ids.map((id) => loadPicture(KINDS[id].src))),
      loadPicture(SPROUT.src),
      loadPicture(EGG.src),
      loadPicture(DROP.src),
    ]);
    this.art = { pics: Object.fromEntries(ids.map((id, i) => [id, pics[i]])), sprout, egg, drop };
  }

  // Keep the clumps' turns in the shared garden from now on (js/shared.js),
  // so every garden agrees which clump has which things.
  useClumps(store) {
    this.clumps = store;
  }

  // ---------- fields ----------

  // Which fresh flowers are close to which, and so which fields there are.
  // Each is named after the first of its flowers' ids, so every garden calls
  // it the same. A flower in someone's hand (ours, or carried in another
  // garden) isn't anywhere yet: it leaves its clump when it's picked up and
  // joins one when it's put down, never one it's only carried over.
  #look(now) {
    const g = this.garden;
    const fresh = g.flowers.filter((f) => f !== g.dragging && !f.carry && f.bloomGoneAt(now) <= 1 - FRESH);
    const parent = fresh.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < fresh.length; i++) {
      for (let j = i + 1; j < fresh.length; j++) {
        const dx = (fresh[i].nx - fresh[j].nx) * REF.w;
        const dy = (fresh[i].ny - fresh[j].ny) * REF.ground;
        if (dx * dx + dy * dy < LINK * LINK) parent[find(i)] = find(j);
      }
    }
    const groups = new Map();
    fresh.forEach((f, i) => {
      const root = find(i);
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(f);
    });

    // the clumps, the bigger first: when one splits, the bigger part stays the
    // field it was
    const clumps = [...groups.values()].filter((m) => m.length >= FIELD_MIN).map((members) => {
      const ids = members.map((f) => f.id).sort();
      return { id: ids[0], ids, members };
    });
    clumps.sort((a, b) => b.ids.length - a.ids.length || (a.id < b.id ? -1 : 1));
    // which field each one is: the one of its name, or else the one it has
    // grown out of (the flower it went by has left it): it keeps everything
    // that one has. A field goes on as one clump only.
    const taken = new Set(clumps.filter((c) => this.fields.has(c.id)).map((c) => c.id));
    for (const c of clumps) {
      c.field = this.fields.get(c.id) ?? [...this.fields.values()].find((f) => f.alive && !taken.has(f.id) && c.ids.filter((m) => f.members.has(m)).length >= 3);
      if (c.field) taken.add(c.field.id);
    }
    this.#turn(clumps);

    const alive = new Set();
    for (const { id, members, field: was, level, n } of clumps) {
      let field = was;
      if (field && field.id !== id) this.#rename(field, id);
      if (!field) this.fields.set(id, (field = { id, things: new Map(), key: '' }));
      alive.add(id);
      field.alive = true;
      field.members = new Set(members.map((f) => f.id));
      field.n = n;
      // (where its flowers stand too: one moved and put back down in it again
      // has its grass grow where it stands now)
      const key = `${level}:${members.map((f) => `${f.id}@${Math.round(f.nx * 200)},${Math.round(f.ny * 200)}`).sort().join()}`;
      if (key !== field.key) {
        if (field.level !== level) field.since = Date.now();
        field.key = key;
        field.level = level;
        this.#furnish(field, members);
      }
    }
    for (const field of this.fields.values()) {
      if (alive.has(field.id) || !field.alive) continue;
      field.alive = false;
      field.key = ''; // (so it has its things again if it comes back)
      for (const thing of field.things.values()) thing.want = 0;
    }
  }

  #rename(field, id) {
    this.fields.delete(field.id);
    field.id = id;
    this.fields.set(id, field);
    for (const t of field.things.values()) if (t.kind === 'prop') t.id = `p:${id}:${t.which}`;
  }

  // Which of the LEVELS each clump has, so that no two have the same set of
  // things while there's a set no clump has:
  //   - one that's been here all along keeps its own (and one grown out of
  //     another carries on with that one's), its things standing already;
  //   - one coming back has its own again, unless another clump has it now;
  //   - a new one gets the next set in turn that no clump here has (with none
  //     free, simply the next: the turns go round again);
  //   - of two with the same set, the newer changes to a free one once there
  //     is one (its things wither and the new ones grow).
  // Whoever's garden sees a clump first writes its turn down for everyone (n
  // counts the turns, so the next one knows where they've got to), and turns
  // old enough are forgotten.
  #turn(clumps) {
    const L = LEVELS.length;
    const all = this.clumps.get();
    const levelOf = (r) => (Number.isFinite(r?.level) ? ((r.level % L) + L) % L : null);
    const newest = (all) => Object.values(all).reduce((m, r) => (Number.isFinite(r?.n) && r.n > (m?.n ?? 0) ? r : m), null);
    const used = new Set();
    const give = (c, level, n) => {
      Object.assign(c, { level, n });
      used.add(level);
    };
    // the next turn, for clump c: written down after the newest there is
    const next = (c, all) => {
      const last = newest(all);
      const from = last ? (levelOf(last) ?? 0) + 1 : 0;
      let k = 0;
      while (k < L && used.has((from + k) % L)) k++;
      return { id: c.id, n: (last?.n ?? 0) + 1, level: (from + (k < L ? k : 0)) % L, at: Date.now() };
    };

    // the ones going on as they were, the longest here first
    const going = clumps.filter((c) => c.field?.alive && levelOf(c.field) != null).sort((p, q) => (p.field.n ?? 0) - (q.field.n ?? 0));
    const twins = [];
    for (const c of going) {
      if (used.has(levelOf(c.field))) twins.push(c);
      else give(c, levelOf(c.field), c.field.n);
    }
    // then the ones coming back to theirs, then the new ones
    const fresh = [];
    for (const c of clumps) {
      if (going.includes(c)) continue;
      const kept = all[c.id];
      if (levelOf(kept) != null && !used.has(levelOf(kept))) give(c, levelOf(kept), kept.n);
      else fresh.push(c);
    }
    for (const c of fresh) {
      const mine = next(c, all);
      if (all[c.id]) {
        // (the turn kept for it is another clump's now: it gives it up)
        this.clumps.put(mine);
        give(c, mine.level, mine.n);
      } else {
        this.clumps.claim(c.id, (all) => next(c, all));
        const r = this.clumps.get()[c.id];
        if (levelOf(r) != null && !used.has(levelOf(r))) give(c, levelOf(r), r.n);
        else give(c, mine.level, mine.n);
      }
    }
    // the twins last: each changes to a free set if there's one left
    for (const c of twins) {
      const mine = next(c, all);
      if (!used.has(mine.level)) {
        this.clumps.put(mine);
        give(c, mine.level, mine.n);
      } else {
        give(c, levelOf(c.field), c.field.n);
      }
    }
    // those going on as they were, written down under the name they go by
    // now (unless someone has written something else down since)
    for (const c of going) {
      const kept = all[c.id];
      if (c.level === levelOf(c.field) && levelOf(kept) !== c.level && !(kept?.at > c.field.since)) this.clumps.put({ id: c.id, n: c.n, level: c.level, at: c.field.since });
    }

    const now = Date.now();
    const last = newest(all);
    for (const r of Object.values(all)) {
      if (r && r !== last && now - r.at > KEEP_CLUMPS_MS && !this.fields.has(r.id)) this.clumps.remove(r.id);
    }
  }

  // What a field has, for the flowers in it now: a tuft of grass either side
  // of each flower's foot and one in each gap between neighbours, and the two
  // things that are its turn (and a nest, with seven flowers or more).
  //
  // Everything grows where it's put and stays there: nothing slides about
  // with the flowers. A thing the field still has stays as it is; one that's
  // to be somewhere else now withers where it is while a new one grows in its
  // new place; things it no longer has wither away. Its mushroom, log and so
  // on stay where they are as long as they're still among its flowers; the
  // rest go in the widest gaps left, from left to right.
  #furnish(field, members) {
    const { art } = this;
    const want = new Map(); // key → { place, make }
    const sorted = [...members].sort((a, b) => a.nx - b.nx || (a.id < b.id ? -1 : 1));

    for (const f of sorted) {
      const h = hashText(f.id);
      for (const side of [-1, 1]) {
        want.set(`grass:${f.id}:${side}`, {
          place: { nx: f.nx, ny: f.ny, dx: side * (16 + ((h >>> (side > 0 ? 3 : 7)) % 12)) },
          make: () => ({ kind: 'grass', ...sprayTuft(h + side, 8 + (h % 5) + (side > 0 ? 1 : 0)), phase: (h % 100) / 16 }),
        });
      }
    }
    const gaps = [];
    for (let i = 0; i + 1 < sorted.length; i++) {
      const [a, b] = [sorted[i], sorted[i + 1]];
      const nx = (a.nx + b.nx) / 2;
      gaps.push({ nx: clamp(nx, 0.03, 0.97), ny: Math.min(1.04, Math.max(a.ny, b.ny) + 0.05), dx: 0, w: (b.nx - a.nx) * REF.w });
      want.set(`grass:${a.id}|${b.id}`, {
        place: { nx, ny: (a.ny + b.ny) / 2, dx: 0 },
        make: () => ({ kind: 'grass', ...sprayTuft(hashText(a.id + b.id), 9), phase: 3.3 }),
      });
    }

    const kinds = [...LEVELS[field.level], ...(members.length >= BIG ? ['nest'] : [])];
    const among = (p) =>
      p.nx >= sorted[0].nx - END - 0.02 && p.nx <= sorted.at(-1).nx + END + 0.02 && p.ny >= Math.min(...members.map((f) => f.ny)) - 0.05 && p.ny <= Math.max(...members.map((f) => f.ny)) + 0.1;
    const places = new Map(); // kind → place
    for (const kind of kinds) {
      const there = field.things.get(`prop:${kind}`);
      if (there?.want && among(there.place)) places.set(kind, there.place);
    }
    // Where the rest go: the widest gaps, then just past either end of the
    // clump, as long as it's clear of the ones already there; only if there's
    // nowhere clear, the widest gap anyway.
    const ends = [sorted[0], sorted.at(-1)].map((f, i) => ({ nx: clamp(f.nx + (i ? END : -END), 0.03, 0.97), ny: Math.min(1.04, f.ny + 0.05), dx: 0 }));
    const candidates = [...[...gaps].sort((p, q) => q.w - p.w), ...ends];
    const clear = (p, taken) => taken.every((q) => Math.abs(q.nx - p.nx) * REF.w >= PROP_GAP * 1.9);
    const left = kinds.filter((k) => !places.has(k));
    const chosen = [];
    for (const c of candidates) if (chosen.length < left.length && clear(c, [...places.values(), ...chosen])) chosen.push(c);
    for (const c of candidates) if (chosen.length < left.length && !chosen.includes(c)) chosen.push(c);
    chosen.sort((p, q) => p.nx - q.nx);
    left.forEach((kind, i) => chosen[i] && places.set(kind, chosen[i]));
    for (const [kind, { nx, ny, dx }] of places) {
      want.set(`prop:${kind}`, {
        place: { nx, ny, dx },
        make: () => ({
          kind: 'prop',
          which: kind,
          id: `p:${field.id}:${kind}`,
          spot: new FieldSpot(KINDS[kind], copy(art.pics[kind]), { sprout: copy(art.sprout), egg: copy(art.egg), drop: copy(art.drop) }),
        }),
      });
    }

    // (closer than this, in px of the reference screen, is the same place)
    const same = (a, b) => Math.abs(a.nx - b.nx) * REF.w < 6 && Math.abs(a.ny - b.ny) * REF.ground < 6 && a.dx === b.dx;
    for (const [key, { place, make }] of want) {
      let thing = field.things.get(key);
      if (thing && !same(thing.place, place)) {
        // it's to be somewhere else now: this one withers where it is
        thing.want = 0;
        field.things.delete(key);
        field.things.set(`${key}~${(this.moved = (this.moved || 0) + 1)}`, thing);
        thing = null;
      }
      if (!thing) field.things.set(key, (thing = { amount: 0, ...make(), place }));
      thing.want = 1;
    }
    for (const [key, thing] of field.things) if (!want.has(key)) thing.want = 0;
  }

  // Where a field's things stand on this screen: where each was put.
  #stand(field) {
    const g = this.garden;
    const s = g.scale;
    for (const thing of field.things.values()) {
      const { nx, ny, dx } = thing.place;
      const at = { x: nx * g.w + dx * s, y: g.groundY(ny) };
      if (thing.kind === 'prop') thing.spot.placeAt(at, s);
      else thing.at = at;
    }
  }

  // ---------- resting ----------

  // What the pointer is on now: a flower, one of a field's props, or nothing.
  // Moving off a spot, the bee gets up at once; it lands once the pointer has
  // stayed on one a moment (update).
  point(target) {
    const id = !target ? null : target.pixels ? `f:${target.id}` : target.id;
    if (id === this.over) return;
    this.over = id;
    this.overAt = performance.now();
    this.full = null;
    if (id !== this.resting) this.#rest(null);
  }

  // The garden isn't the place we're in (or something's open over it): our bee
  // gets up.
  leave() {
    this.point(null);
  }

  #rest(id) {
    if (id === this.resting) return;
    this.resting = id;
    this.restAt = Date.now();
    if (!id) {
      this.bee.perch = null;
      this.bee.rest = null;
    }
  }

  // Everything to rest on right now, by name: every flower that's still
  // there to be tended, and the props of fields that are there.
  #findSpots(now) {
    const spots = new Map();
    for (const f of this.garden.flowers) {
      if (!f.canTend(now)) continue;
      spots.set(`f:${f.id}`, { seats: FLOWER_SEATS, seatAt: (i) => this.#onFlower(f, i) });
    }
    for (const field of this.fields.values()) {
      if (!field.alive) continue;
      for (const thing of field.things.values()) {
        if (thing.kind === 'prop' && thing.want && thing.amount > 0.6) spots.set(thing.id, { seats: thing.spot.seats.length, seatAt: (i) => thing.spot.seatAt(i), prop: thing });
      }
    }
    return spots;
  }

  // Where seat i of a flower is on screen, going along as it sways.
  #onFlower(f, i) {
    const [px, py] = flowerSeats(f)[i];
    const { x, y, s } = this.garden.placementOf(f);
    const lx = (px - f.box.cx) * s;
    const ly = (py - f.box.bottom - f.lift) * s;
    return { x: x + lx + (f.shear || 0) * ly, y: y + ly };
  }

  // Who sits where: as at the tree, every bee resting here, ours and other
  // people's, in the order they sat down (and by their keys, sat down at the
  // very same moment), so every garden agrees; a spot holds as many as it has
  // seats.
  #seat() {
    const by = new Map([...this.spots.keys()].map((id) => [id, []]));
    for (const o of this.others()) by.get(o.spot)?.push(o);
    if (this.resting) by.get(this.resting)?.push({ spot: this.resting, at: this.restAt, key: this.key });
    for (const [id, list] of by) {
      list.sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      list.length = Math.min(list.length, this.spots.get(id).seats);
    }
    this.seating = by;
  }

  // Where the bee with `key` resting on spot `id` sits, in the garden's px,
  // or null if it hasn't got a seat there (for js/bees.js).
  seatOf(id, key) {
    const spot = this.spots.get(id);
    const i = this.seating.get(id)?.findIndex((b) => b.key === key) ?? -1;
    return spot && i >= 0 ? spot.seatAt(i) : null;
  }

  // Are any bees resting on this flower?
  busy(f) {
    return (this.seating.get(`f:${f.id}`)?.length ?? 0) > 0;
  }

  // The prop under the pointer, the one in front first.
  propAt(x, y) {
    for (const p of [...this.#props()].reverse()) if (p.amount > 0.6 && p.want && p.spot.hit(x, y)) return p;
    return null;
  }

  poke(prop) {
    prop.spot.poked = 1;
  }

  *#props() {
    for (const field of this.fields.values()) for (const t of field.things.values()) if (t.kind === 'prop') yield t;
  }

  // ---------- every frame ----------

  // `active`: whether the garden is the place we're in, with nothing open on it
  update(dt, now, active) {
    if (!this.art) return;
    const g = this.garden;
    const still = this.still();

    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = LOOK_S;
      this.#look(now);
    }

    // a field's things grow in and wither away, each in its own time
    for (const field of this.fields.values()) {
      for (const [key, thing] of field.things) {
        thing.amount = clamp(thing.amount + (thing.want ? dt / GROW_S : -dt / FADE_S), 0, 1);
        if (!thing.want && thing.amount <= 0) field.things.delete(key);
        const level = Math.round((1 - thing.amount) * 60) / 60;
        for (const pic of thing.kind === 'prop' ? [thing.spot.pic, ...Object.values(thing.spot.parts)] : [thing.pic]) pic.paint(level);
      }
      if (!field.alive && !field.things.size) this.fields.delete(field.id);
      else this.#stand(field);
    }

    this.spots = this.#findSpots(now);
    if (!active) this.leave();
    // the pointer's stayed on a spot a moment: our bee lands on it, if there's
    // a seat free (if not, it stays up till the pointer's tried somewhere else)
    const want = this.over;
    if (active && want && !this.resting && want !== this.full && performance.now() - this.overAt >= REST_MS) {
      const spot = this.spots.get(want);
      const taken = this.others().filter((o) => o.spot === want).length;
      if (spot && taken < spot.seats) this.#rest(want);
      else if (spot) this.full = want;
    }
    this.#seat();
    // its spot went (the flower withered, the field went), or it came second
    // to someone sitting down at the same moment on the last seat: up again
    if (this.resting && !this.seating.get(this.resting)?.some((b) => b.key === this.key)) {
      if (this.spots.has(this.resting)) this.full = this.resting;
      this.#rest(null);
    }

    for (const p of this.#props()) p.spot.update(dt, (this.seating.get(p.id)?.length ?? 0) > 0, still);

    // our bee, on its seat as that moves (on screen, as the garden scrolls);
    // a little above it, so it sits on the flower rather than in it
    if (this.resting) {
      const seat = this.seatOf(this.resting, this.key);
      this.bee.perch = { x: seat.x - g.view, y: seat.y - settings.beeSize * 0.3 };
      Object.assign(this.bee, { rest: this.resting, restAt: this.restAt, restKey: this.key });
    }
  }

  // ---------- drawing ----------

  // The fields' grass, on the ground behind every flower, swaying a little.
  drawGround(ctx, t) {
    const s = this.garden.scale;
    const still = this.still();
    for (const field of this.fields.values()) {
      for (const g of field.things.values()) {
        if (g.kind !== 'grass' || !g.at || g.amount <= 0) continue;
        const shear = still ? 0 : Math.sin(t * 0.9 + g.phase) * 0.06;
        ctx.save();
        ctx.translate(Math.round(g.at.x), Math.round(g.at.y));
        ctx.transform(1, 0, shear, 1, 0, 0);
        ctx.drawImage(g.pic.canvas, Math.round(-g.foot[0] * s), Math.round(-g.foot[1] * s), g.pic.w * s, g.pic.h * s);
        ctx.restore();
      }
    }
  }

  // The props, each with how far down the screen it stands, for the garden
  // to draw among its flowers (lower ones in front).
  standing() {
    const out = [];
    for (const p of this.#props()) if (p.amount > 0) out.push({ y: p.spot.F.y, draw: (ctx) => p.spot.draw(ctx) });
    return out.sort((a, b) => a.y - b.y);
  }
}
