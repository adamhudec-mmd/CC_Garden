// Everyone else's bees. Each garden tells the room where its own bee is (as a
// share of its screen, so it lands on the same spot of a garden of any size)
// and which place it's in; the bees of people in the same place fly here too.
// Positions go through playhtml presence, which nobody stores and which goes
// when its owner does. It takes about 20 writes a second at most, so a bee is
// sent ~12 times a second and glides between those on the same spring the
// following bee uses.
//
// A flower being dragged rides along in the same message (one message, so the
// two together stay inside that budget): the others see it carried across
// their garden, and when it's let go it settles where the room says it was put.
//
// So does the spot a bee is resting on at the tree (js/hub.js): it's said by
// name, with when it sat down and a key of its own, and every garden sits
// that bee on the same seat of the same spot of its own tree, whatever the
// size of its screen (js/hub.js decides who has which seat).

import { settings, onSettings } from './settings.js';
import { smoothDamp } from './bee.js';

const SEND_MS = 80; // how often our bee's position goes out, at most
const GLIDE_S = 0.12; // how long another bee takes to catch up with where it was last seen
const KEY = 'bee';

// The places where bees meet. In the studio or the album nobody's in the
// garden, so their bee isn't either, and no other bees fly over the sheet.
const MEETING = new Set(['gate', 'garden', 'tree']);

export class OtherBees {
  // people: playhtml.people · bee: our own Bee · where(): the place we're in ·
  // garden: for the flower we're carrying and the ones others carry ·
  // seat(place, spot, key): where the bee with that key resting on that spot
  // sits on our screen (in the garden, in its own px), or null if it hasn't got a seat
  constructor(people, bee, where, garden, { seat = () => null } = {}) {
    this.people = people;
    this.bee = bee;
    this.where = where;
    this.garden = garden;
    this.seat = seat;
    this.others = new Map(); // pid → { el, at, vel, target, facing }
    this.carried = new Map(); // pid → id of the flower they're carrying
    this.lastSent = 0;
    this.sent = 'null';
    this.last = 0;

    people.onChange([KEY], (everyone) => this.#heard(everyone));
    onSettings(() => {
      for (const o of this.others.values()) o.el.style.width = `${settings.beeSize}px`;
    });
    // say we've gone as the tab goes, rather than waiting to be timed out
    window.addEventListener('pagehide', () => this.#send(null, true));
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  // ---------- our bee, out ----------

  // { p: place, x, y, f: our bee, r, rt, rk: the spot it's resting on, since
  // when and its key there, d: the flower we're carrying }, or null
  #mine() {
    const { bee } = this;
    const place = this.where();
    if (!MEETING.has(place)) return null;
    const r = (v) => Math.round(v * 10000) / 10000;
    const msg = { p: place };
    // (a finger has no bee, but can still carry a flower)
    if (bee.at && bee.el.classList.contains('shown')) {
      const { x, y } = this.#share(place, bee.at);
      Object.assign(msg, { x: r(x), y: r(y), f: bee.facing });
      if (bee.rest) Object.assign(msg, { r: bee.rest, rt: bee.restAt, rk: bee.restKey });
    }
    const d = this.garden.dragging;
    if (d && place === 'garden') msg.d = { id: d.id, nx: r(d.nx), ny: r(d.ny) };
    return 'x' in msg || msg.d ? msg : null;
  }

  // Screen px ↔ shares of the place: the gate and the tree are one screen,
  // the garden is as wide as the garden (on a phone, wider than the screen,
  // and scrolled).
  #share(place, { x, y }) {
    const g = this.garden;
    if (place === 'garden') return { x: (x + g.view) / g.w, y: y / g.h };
    return { x: x / window.innerWidth, y: y / window.innerHeight };
  }

  // (in the garden's own px, so a bee doesn't lag behind as the garden scrolls)
  #px(place, { x, y }) {
    const g = this.garden;
    if (place === 'garden') return { x: x * g.w, y: y * g.h };
    return { x: x * window.innerWidth, y: y * window.innerHeight };
  }

  #send(value, now = false) {
    const t = performance.now();
    const text = JSON.stringify(value);
    if (text === this.sent || (!now && t - this.lastSent < SEND_MS)) return;
    this.sent = text;
    this.lastSent = t;
    try {
      this.people.setMyPresence(KEY, value);
    } catch {
      /* the room isn't there right now: try again next time */
    }
  }

  // ---------- theirs, in ----------

  #heard(everyone) {
    const seen = new Set();
    const carrying = new Map(); // pid → { id, nx, ny }
    for (const person of everyone) {
      if (person.isMe) continue;
      const b = person.presence?.[KEY];
      if (!b) continue;
      const d = b.d;
      if (b.p === 'garden' && d && typeof d.id === 'string' && Number.isFinite(d.nx) && Number.isFinite(d.ny)) {
        carrying.set(person.pid, d);
      }
      if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      seen.add(person.pid);
      let o = this.others.get(person.pid);
      if (!o) {
        o = this.#hatch();
        this.others.set(person.pid, o);
      }
      o.target = { x: b.x, y: b.y };
      o.place = b.p;
      o.facing = b.f === -1 ? -1 : 1;
      o.rest = typeof b.r === 'string' && b.r.length < 40 ? b.r : null;
      o.restAt = Number.isFinite(b.rt) ? b.rt : 0;
      o.restKey = typeof b.rk === 'string' && b.rk ? b.rk.slice(0, 16) : person.pid;
    }
    for (const [pid, o] of this.others) {
      if (seen.has(pid)) continue;
      o.el.remove();
      this.others.delete(pid);
    }
    this.#carry(carrying);
  }

  // Flowers in other people's hands: carried along, and let go when they are.
  #carry(carrying) {
    const find = (id) => this.garden.flowers.find((f) => f.id === id);
    for (const d of carrying.values()) {
      const f = find(d.id);
      if (f) this.garden.carry(f, d.nx, d.ny);
    }
    for (const [pid, id] of this.carried) {
      if (carrying.get(pid)?.id === id) continue;
      const f = find(id);
      if (f) this.garden.letGo(f);
    }
    this.carried = new Map([...carrying].map(([pid, d]) => [pid, d.id]));
  }

  #hatch() {
    const el = document.createElement('img');
    el.src = 'img/bee.png';
    el.alt = '';
    el.className = 'bee other';
    el.setAttribute('aria-hidden', 'true');
    el.draggable = false;
    el.style.width = `${settings.beeSize}px`;
    document.body.append(el);
    return { el, at: null, vel: { x: 0, y: 0 }, target: null, facing: 1, place: null, rest: null, restAt: 0, restKey: '' };
  }

  // Other people's bees resting in `place` right now: [{ spot, at, key }].
  sitters(place) {
    const out = [];
    for (const o of this.others.values()) {
      if (o.rest && o.place === place && o.target) out.push({ spot: o.rest, at: o.restAt, key: o.restKey });
    }
    return out;
  }

  // ---------- every frame ----------

  frame(now) {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - (this.last || now)) / 1000 || 1 / 60));
    this.last = now;
    this.#send(this.#mine());

    const here = this.where();
    const scrolled = here === 'garden' ? this.garden.view : 0;
    for (const o of this.others.values()) {
      const show = !!o.target && MEETING.has(here) && o.place === here;
      o.el.classList.toggle('shown', show);
      if (!show) {
        o.at = null; // when it's back, it appears where it is rather than flying in from afar
        continue;
      }
      // resting on a spot: on its seat there on our tree, sitting on it rather
      // than in it (one that hasn't got a seat flies where it is). In the
      // garden's own px, so it doesn't lag as the garden scrolls.
      const seat = o.rest && this.seat(here, o.rest, o.restKey);
      const spot = seat ? { x: seat.x, y: seat.y - settings.beeSize * 0.3 } : this.#px(here, o.target);
      if (!o.at) {
        o.at = spot;
        o.vel = { x: 0, y: 0 };
      } else {
        const [x, vx] = smoothDamp(o.at.x, spot.x, o.vel.x, GLIDE_S, dt);
        const [y, vy] = smoothDamp(o.at.y, spot.y, o.vel.y, GLIDE_S, dt);
        o.at = { x, y };
        o.vel = { x: vx, y: vy };
      }
      // over a part of the garden that's scrolled out of sight (on a phone), it's off screen
      o.el.style.transform = `translate(${o.at.x - scrolled}px, ${o.at.y}px) translate(-50%, -50%) scale(${o.facing}, 1)`;
    }
  }
}
