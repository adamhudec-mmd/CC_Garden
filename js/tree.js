// The tree: a place of its own, off in the top right corner of the garden,
// and a place to hang about. A big sprayed tree full of funny fruit
// (img/tree@2x.png, sprayed by tools/make-assets.mjs), with a swing hanging
// off its lowest branch for two bees to sit on together. Round the tree are
// more spots for bees to rest on, and leaves and clouds to play with
// (js/hub.js). The curly vine coming up out of the bottom edge points the way
// back to the garden. Like the gate, the whole place grows in over the garden
// and withers away again when you leave (see scene.js).

import { artScale } from './config.js';
import { loadPicture } from './picture.js';
import { Scene } from './scene.js';
import { Hub } from './hub.js';
import { PoemNote } from './poem.js';

const NOBODY = () => [];

// Where things are, in px of the pictures (each has 8 px of empty paper all
// round; their PNGs have 2 × 2 finer pixels to each px, js/picture.js).
// tools/make-assets.mjs draws them to match.
const TREE = [376, 400]; // the tree
const SWING_AT = [48, 228]; // top left of the swing on the tree
const KNOT = 11; // how far down the swing the ropes are tied to the branch: it swings from there
// the vine: where it comes out of the ground (the screen's bottom edge),
// its stem's foot there, and the tip of its arrowhead
const VINE_GROUND = 86;
const VINE_FOOT = 132;
const VINE_TIP = 14;

export class TreeScene extends Scene {
  // bee: our own (js/bee.js) · others(): other people's bees resting here
  // (js/bees.js)
  constructor(root, { onBack, bee, others = NOBODY }) {
    super(root);
    this.onBack = onBack;
    this.hub = new Hub(this.canvas, {
      bee,
      others,
      active: () => this.isHere,
      still: () => this.still,
    });
    this.way = root.querySelector('.way');
    // a poem on a note tied to the swing
    this.poem = new PoemNote(root.querySelector('.swing-note'), root.querySelector('.swing-poem'), { still: () => this.still });
    this.hover = { way: false };
    this.#bind();
    this.boot();
  }

  async loadPictures() {
    [this.tree, this.swing, this.vine] = await Promise.all([
      loadPicture('img/tree@2x.png'),
      loadPicture('img/swing@2x.png'),
      loadPicture('img/vine@2x.png'),
      this.hub.load(),
    ]);
  }

  get pieces() {
    return [this.tree, this.swing, this.vine, ...this.hub.pictures];
  }

  #bind() {
    // hovering a pointer or a keyboard focus both count, like the gate's gap
    const way = this.way;
    way.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') this.hover.way = true;
    });
    way.addEventListener('pointerleave', () => (this.hover.way = false));
    way.addEventListener('focus', () => (this.hover.way = way.matches(':focus-visible')));
    way.addEventListener('blur', () => (this.hover.way = false));
    way.addEventListener('click', () => this.isHere && this.onBack());
    window.addEventListener('keydown', (e) => {
      if (this.isHere && e.key === 'Escape' && !e.target.closest?.('#dev')) this.onBack();
    });
  }

  changed() {
    this.poem.button.classList.toggle('shown', this.isHere);
    this.poem.button.inert = !this.isHere;
    if (!this.isHere) this.poem.close({ now: true });
    // nothing to press while it's coming or going
    this.way.inert = !this.isHere;
    if (!this.isHere) this.hub.leave();
    if (this.state === 'away') this.hover.way = false;
    // arriving by keyboard: start on the way back
    if (this.isHere && this.focusOnArrival) {
      this.focusOnArrival = false;
      this.way.focus({ preventScroll: true });
    }
  }

  show(opts = {}) {
    this.focusOnArrival = !opts.instant;
    if (this.state === 'away') this.hub.arrive();
    return super.show(opts);
  }

  // ---------- layout ----------

  layout(w, h) {
    const m = 16;
    const [W, H] = TREE;
    // the same grain as the garden, as long as the whole tree fits
    const s = Math.min(artScale(w, h), (h * 0.84) / H, (w - 2 * m) / W);
    this.s = s;
    this.at = { x: Math.round((w - W * s) / 2), y: Math.round((h - H * s) / 2) };

    // the swing hangs from its knots on the branch; the hub swings it, with
    // the bees on it
    this.pivot = { x: Math.round(this.at.x + SWING_AT[0] * s), y: Math.round(this.at.y + (SWING_AT[1] + KNOT) * s) };
    this.hub.layout(w, h, s, this.at);
    this.hub.hangSwing(this.pivot, KNOT);

    // the way back: the vine comes up out of the bottom edge (the rest of it
    // is below the screen), its head near the left edge
    const vine = this.vine;
    const left = Math.round(Math.max(12, w * 0.02) - VINE_TIP * s);
    const top = Math.round(h - VINE_GROUND * s);
    this.vineAt = { left, top, foot: { x: Math.round(left + VINE_FOOT * s), y: h } };
    const x0 = Math.max(0, left + 4 * s);
    Object.assign(this.way.style, {
      left: `${x0}px`,
      top: `${top + 4 * s}px`,
      width: `${Math.min(w, left + (vine.w - 4) * s) - x0}px`,
      height: `${h - top - 4 * s}px`,
    });
  }

  // The poem's note is tied to the swing's left rope, a little way down, and
  // hangs beside it, going to and fro with it.
  #hangPoem() {
    const { s, pivot } = this;
    const sway = this.hub.sway || 0;
    const nw = Math.max(46, 60 * s); // (big enough to press on a phone)
    const lx = this.swing.w * 0.19 * s;
    const ly = (this.swing.h - KNOT - 10) * s * 0.32;
    const x = pivot.x + lx + sway * ly;
    const y = pivot.y + ly;
    const b = this.poem.button;
    b.style.width = `${nw}px`;
    b.style.height = `${(nw * 132) / 140}px`;
    b.style.left = `${(x - nw).toFixed(1)}px`;
    b.style.top = `${y.toFixed(1)}px`;
    b.style.transform = `matrix(1, 0, ${sway.toFixed(4)}, 1, 0, 0) rotate(-8deg)`;
  }

  // ---------- frames ----------

  draw(ctx, t) {
    const { s, at } = this;
    const put = (pic, x, y) => ctx.drawImage(pic.canvas, Math.round(x), Math.round(y), pic.w * s, pic.h * s);
    const dt = this.lastT == null ? 0 : Math.min(0.05, Math.max(0, t - this.lastT));
    this.lastT = t;
    this.hub.update(dt);

    put(this.tree, at.x, at.y);
    // the spots to rest on stand on the ground, behind the swing
    this.hub.drawSpots(ctx);

    // the swing, going to and fro as the hub swings it
    ctx.save();
    ctx.translate(this.pivot.x, this.pivot.y);
    ctx.transform(1, 0, this.hub.sway, 1, 0, 0);
    put(this.swing, 0, -KNOT * s);
    ctx.restore();
    this.#hangPoem();

    // the vine pointing back to the garden, swaying from where it comes out
    // of the ground, more when wanted
    const amp = this.still ? 0 : this.hover.way ? 0.07 : 0.015;
    const lean = Math.sin(t * (this.hover.way ? 2.4 : 0.8)) * amp;
    const { foot } = this.vineAt;
    ctx.save();
    ctx.translate(foot.x, foot.y);
    ctx.transform(1, 0, lean, 1, 0, 0);
    ctx.drawImage(this.vine.canvas, Math.round(-VINE_FOOT * s), Math.round(-VINE_GROUND * s), this.vine.w * s, this.vine.h * s);
    ctx.restore();

    // the leaves and clouds, over everything
    this.hub.drawToys(ctx, t);
  }
}
