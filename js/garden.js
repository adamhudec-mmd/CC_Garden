import { ART, DETAIL, artScale } from './config.js';
import { Flower } from './flower.js';
import { smoothDamp } from './bee.js';
import { settings, onSettings } from './settings.js';

const CARRY_GLIDE_S = 0.12; // how long a flower someone else carries takes to catch up with their hand
const DROP_WAIT_MS = 2000; // after they let go, how long it waits for where they put it down

// The garden is exactly one screen: no scrolling, flowers are placed by
// fractions of the viewport so they keep their spots when it resizes. At the
// back of it stand the places it leads to (places.js), behind the flowers.
export class Garden {
  // onChange(kind, flowers): 'plant', 'move', 'remove' or 'gone' (withered away)
  constructor(canvas, { onTend, onChange }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onTend = onTend;
    this.onChange = onChange;
    this.flowers = [];
    this.hovered = null;
    this.places = [];
    this.hotPlace = null; // the place the pointer is over
    this.active = true;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.#bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    onSettings(() => this.#sizeFlowers());
    requestAnimationFrame((t) => this.#frame(t));
  }

  // ---------- layout ----------

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.scale = artScale(this.w, this.h); // per BASE px, for the places
    this.#sizeFlowers();
    for (const p of this.places) p.layout(this.w, this.h, this.scale);
  }

  // Every flower is drawn at the same size, which follows the screen, made
  // bigger or smaller by the flower size in dev mode (settings.flowerSize).
  #sizeFlowers() {
    const k = Number(settings.flowerSize);
    this.flowerSize = Number.isFinite(k) && k > 0 ? Math.min(3, Math.max(0.25, k)) : 1;
    this.flowerScale = (this.scale / DETAIL) * this.flowerSize; // per art px of a drawing
  }

  // ny 0..1 spans the strip of ground new flowers are planted in; people can
  // drag them anywhere, up into the sky too. Lower flowers are drawn in front.
  groundY(ny) {
    return this.h * (0.6 + 0.36 * ny);
  }

  nyFor(y) {
    return (y / this.h - 0.6) / 0.36;
  }

  // ---------- places ----------

  addPlace(place) {
    this.places.push(place);
    place.layout(this.w, this.h, this.scale);
  }

  placeAt(px, py) {
    return this.places.find((p) => p.hit(px, py)) || null;
  }

  // ---------- flowers ----------

  setFlowers(list) {
    this.flowers = list;
    if (!list.includes(this.hovered)) this.hovered = null;
    this.#sort();
  }

  #sort() {
    this.flowers.sort((a, b) => a.ny - b.ny);
  }

  // Would a flower standing here hide one of the places at the back?
  #inTheWay(nx, ny) {
    const s = this.scale * this.flowerSize;
    const x = nx * this.w;
    const y = this.groundY(ny);
    const box = { x: x - 50 * s, y: y - 120 * s, w: 100 * s, h: 120 * s };
    return this.places.some(({ rect: r }) => r && box.x < r.x + r.w && box.x + box.w > r.x && box.y < r.y + r.h && box.y + box.h > r.y);
  }

  // Find the most open patch of ground on screen, out of the way of the places.
  findSpot() {
    const groundH = this.h * 0.36;
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < 64; i++) {
      const nx = 0.06 + Math.random() * 0.88;
      const ny = 0.1 + Math.random() * 0.85;
      if (i < 48 && this.#inTheWay(nx, ny)) continue; // if nowhere's free, anywhere will do
      let nearest = Infinity;
      for (const f of this.flowers) {
        const dx = (f.nx - nx) * this.w;
        const dy = (f.ny - ny) * groundH * 2.2;
        nearest = Math.min(nearest, Math.hypot(dx, dy));
      }
      if (nearest > bestScore) {
        bestScore = nearest;
        best = { nx, ny };
      }
    }
    return best;
  }

  // (`more`: anything else the new flower should know, such as its theme)
  plant(pixels, colors, more = {}) {
    const f = new Flower({ ...this.findSpot(), ...more, pixels, colors, tendedAt: Date.now() });
    this.flowers.push(f);
    this.#sort();
    this.onChange('plant', [f]);
    return f;
  }

  remove(flower) {
    this.flowers = this.flowers.filter((f) => f !== flower);
    if (this.hovered === flower) this.hovered = null;
    this.onChange('remove', [flower]);
  }

  #placement(f) {
    const at = f.carry?.at;
    if (at) return { x: at.x, y: at.y, s: this.flowerScale };
    return { x: f.nx * this.w, y: this.groundY(f.ny), s: this.flowerScale };
  }

  // Where a flower stands on screen, and how big its px are (for the bees
  // resting on it, js/meadow.js).
  placementOf(f) {
    return this.#placement(f);
  }

  // ---------- carried by someone else ----------

  // Someone in another garden is carrying this flower: show it in their hand.
  carry(f, nx, ny) {
    if (f === this.dragging) return; // ours to carry here
    f.carry ??= { at: null, vel: { x: 0, y: 0 } };
    f.carry.to = { nx, ny };
    f.carry.letGo = null;
  }

  // They let go (or left). It stays where they had it until the room says
  // where it was put down, then settles there.
  letGo(f) {
    const c = f.carry;
    if (!c || c.letGo) return;
    c.letGo = { at: performance.now(), nx: f.nx, ny: f.ny };
  }

  #glide(f, dt, now) {
    const c = f.carry;
    let to = c.to;
    let home = false;
    if (c.letGo) {
      const putDown = f.nx !== c.letGo.nx || f.ny !== c.letGo.ny;
      if (putDown || now - c.letGo.at > DROP_WAIT_MS) {
        to = { nx: f.nx, ny: f.ny };
        home = true;
      }
    }
    const tx = to.nx * this.w;
    const ty = this.groundY(to.ny);
    if (!c.at) c.at = { x: f.nx * this.w, y: this.groundY(f.ny) }; // it's lifted from where it stood
    const [x, vx] = smoothDamp(c.at.x, tx, c.vel.x, CARRY_GLIDE_S, dt);
    const [y, vy] = smoothDamp(c.at.y, ty, c.vel.y, CARRY_GLIDE_S, dt);
    c.at = { x, y };
    c.vel = { x: vx, y: vy };
    if (home && Math.hypot(tx - x, ty - y) < 0.5 && Math.hypot(vx, vy) < 5) delete f.carry;
  }

  // Put the flower so that its grabbed point (gx, gy, in art px from its base)
  // sits under the pointer.
  #moveTo(f, px, py, gx, gy) {
    const s = this.flowerScale;
    const y = Math.min(this.h, Math.max(this.h * 0.06, py - gy * s));
    f.ny = this.nyFor(y);
    f.nx = Math.min(1, Math.max(0, (px - gx * s) / this.w));
  }

  flowerAt(px, py) {
    for (let i = this.flowers.length - 1; i >= 0; i--) {
      const f = this.flowers[i];
      const { x, y, s } = this.#placement(f);
      const lx = (px - x) / s + f.box.cx;
      const ly = (py - y) / s + f.box.bottom + f.lift;
      const m = 4 * DETAIL;
      if (lx < -m || ly < -m || lx > ART + m || ly > f.box.bottom + f.lift + m) continue;
      if (f.hitTest(lx, ly)) return f;
    }
    return null;
  }

  // ---------- input ----------

  // A button behind the garden at this point (the week's prompt, which sits
  // behind it, index.html), for a press where nothing in the garden covers it.
  #behind(x, y) {
    const els = document.elementsFromPoint(x, y);
    const i = els.indexOf(this.canvas);
    if (i < 0) return null;
    for (const el of els.slice(i + 1)) {
      const button = el.closest?.('button');
      if (button && !button.closest('[inert]')) return button;
    }
    return null;
  }

  // Press a flower and release in place → tend it. Press and drag → move it.
  // Press a place and release in place → go there. Flowers are in front.
  // Pressing where there's nothing, a button behind the garden gets the press.
  #bindInput() {
    const c = this.canvas;
    let g = null; // the current press: one flower or place, one pointer

    c.addEventListener('pointerdown', (e) => {
      if (!this.active || g) return;
      const f = this.flowerAt(e.clientX, e.clientY);
      if (!f) {
        // pressing a field's mushroom, log or nest makes it play for a moment
        const prop = this.meadow?.propAt(e.clientX, e.clientY);
        if (prop) return this.meadow.poke(prop);
        const place = this.placeAt(e.clientX, e.clientY);
        const behind = place ? null : this.#behind(e.clientX, e.clientY);
        if (place || behind) g = { place, behind, id: e.pointerId, moved: false, sx: e.clientX, sy: e.clientY };
        return;
      }
      try { c.setPointerCapture(e.pointerId); } catch {}
      const p = this.#placement(f);
      g = {
        f,
        id: e.pointerId,
        moved: false,
        sx: e.clientX,
        sy: e.clientY,
        // where on the flower it was grabbed, in its own pixels
        gx: (e.clientX - p.x) / p.s,
        gy: (e.clientY - p.y) / p.s,
      };
    });

    c.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      if (!g) {
        if (e.pointerType === 'mouse') {
          this.hovered = this.flowerAt(e.clientX, e.clientY);
          const prop = this.hovered ? null : this.meadow?.propAt(e.clientX, e.clientY);
          this.hotPlace = this.hovered || prop ? null : this.placeAt(e.clientX, e.clientY);
          const behind = this.hovered || prop || this.hotPlace ? null : this.#behind(e.clientX, e.clientY);
          c.classList.toggle('over-flower', !!(this.hovered || prop || this.hotPlace || behind));
          // staying on a flower or a prop a moment, the bee lands on it
          this.meadow?.point(this.hovered || prop || null);
        }
        return;
      }
      if (e.pointerId !== g.id) return;
      if (g.place || g.behind) {
        // places stay put: wandering off the press calls it off
        if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 12) g.moved = true;
        return;
      }
      if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 6) {
        g.moved = true;
        this.dragging = g.f;
        c.classList.add('dragging');
      }
      if (g.moved) {
        this.#moveTo(g.f, e.clientX, e.clientY, g.gx, g.gy);
        // the bees on it go along with it, ours too
        if (e.pointerType === 'mouse') this.meadow?.point(g.f);
      }
    });

    const end = (e) => {
      if (!g || e.pointerId !== g.id) return;
      const { f, place, behind, moved } = g;
      g = null;
      if (behind) {
        if (!moved && e.type === 'pointerup') behind.click();
        return;
      }
      if (place) {
        if (moved || e.type !== 'pointerup') return;
        this.hotPlace = null;
        c.classList.remove('over-flower');
        place.go();
        return;
      }
      if (!moved) {
        // a flower whose stem has begun to go is past saving
        if (e.type === 'pointerup' && f.canTend(Date.now())) this.onTend(f);
        return;
      }
      this.dragging = null;
      c.classList.remove('dragging');
      this.#sort();
      this.onChange('move', [f]);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);

    c.addEventListener('pointerleave', () => {
      if (g?.f) return;
      g = null;
      this.hovered = null;
      this.hotPlace = null;
      c.classList.remove('over-flower');
      this.meadow?.point(null);
    });
  }

  // ---------- render ----------

  #frame(ms) {
    const t = ms / 1000;
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.001, (ms - (this.lastMs ?? ms)) / 1000 || 1 / 60));
    this.lastMs = ms;
    for (const f of this.flowers) if (f.carry) this.#glide(f, dt, ms);
    const ctx = this.ctx;
    const { w, h, dpr } = this;

    // let the dead go
    const dead = this.flowers.filter((f) => f.isGone(now));
    if (dead.length) {
      this.flowers = this.flowers.filter((f) => !dead.includes(f));
      if (dead.includes(this.hovered)) this.hovered = null;
      this.onChange('gone', dead);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // the fields among the flowers, and the bees resting on them (js/meadow.js)
    const meadow = this.meadow;
    meadow?.update(dt, now, this.active);

    // see-through: the page behind is the garden's colour, and the week's
    // prompt is written on it, behind everything in the garden
    ctx.clearRect(0, 0, w, h);

    // the places at the back, far off behind the flowers
    for (const p of this.places) p.draw(ctx, t, this.active && (p === this.hotPlace || p.focused), this.still);

    // the fields' grass, on the ground behind the flowers
    meadow?.drawGround(ctx, t);

    const drawFlower = (f) => {
      const { x, y, s } = this.#placement(f);
      const half = ART * s;
      if (x + half < 0 || x - half > w) return;
      f.update(now);

      // wanted or carried, a flower sways more; with bees resting on it, too
      const amp = f === this.hovered || f === this.dragging || (f.carry && !f.carry.letGo) ? 0.07 : meadow?.busy(f) ? 0.055 : 0.022;
      const shear = Math.sin(t * 0.85 + f.phase) * amp + Math.sin(t * 1.9 + f.phase * 2) * amp * 0.25;
      f.shear = shear; // the bees on it go along with it

      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.transform(1, 0, shear, 1, 0, 0);
      // the grown stem first, so it shows through the grain at the paper's edge
      if (f.stem) ctx.drawImage(f.stem.canvas, -f.box.cx * s, -f.stem.h * s, ART * s, f.stem.h * s);
      ctx.drawImage(f.canvas, -f.box.cx * s, -(f.box.bottom + f.lift) * s, ART * s, ART * s);
      ctx.restore();
    };

    // the flowers, and the fields' mushrooms, logs and nests among them, the
    // lower ones in front; flowers in someone's hand, ours or another's, are
    // drawn on top of everything until set down
    const held = (f) => f === this.dragging || !!f.carry;
    const standing = meadow?.standing() ?? [];
    let k = 0;
    for (const f of this.flowers) {
      if (held(f)) continue;
      const y = this.groundY(f.ny);
      while (k < standing.length && standing[k].y <= y) standing[k++].draw(ctx);
      drawFlower(f);
    }
    while (k < standing.length) standing[k++].draw(ctx);
    const inHand = this.flowers.filter(held);
    if (this.dragging && !this.flowers.includes(this.dragging)) inHand.push(this.dragging);
    for (const f of inHand) drawFlower(f);

    requestAnimationFrame((tt) => this.#frame(tt));
  }
}
