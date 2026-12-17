// The way in. The sprayed fence with its gate swung open (img/gate@2x.png and
// img/fence@2x.png, cut from the original export in _assets and sprayed finer
// by tools/make-assets.mjs), running on past both edges of the screen.
// Hovering the gap between gate and fence brings up the leafy arrow from the
// "enter the garden" drawing (img/arrow@2x.png),
// pointing in; pressing it makes the whole picture wither away the way a
// flower does, and the garden shows through underneath. Going back out
// through the little gate in the garden grows it all back again.
//
// On the fence just past the gap hangs a sign, like the board at the gate of
// a community garden that you read before you go in (img/sign@2x.png, sprayed
// by tools/make-hub.mjs). It swings on its nail now and then, to be noticed,
// and hovered it swings harder; pressed, it's taken down off the fence and
// opened out as a board to read: what this garden is.

import { artScale } from './config.js';
import { loadPicture, runLeft, runRight } from './picture.js';
import { Scene } from './scene.js';
import { PoemNote } from './poem.js';

// Where things sit, in px of the pictures (one pixel of the original gate
// export; the PNGs have 2 × 2 finer pixels to each).
const GAP = 138; // open space between the gate and the fence
const GATE_LEAF = 120; // how much of the open gate must be on screen, left of the gap
const FENCE_SHOWN = 140; // ...and how much fence right of it (the sign hangs there)
const GROUND = 296; // where the fence posts end; the arrow stands here
const DOOR = [40, GROUND + 18]; // top and bottom of the pressable gap

// The fence goes on: a stretch of each drawing, from halfway between two
// posts to halfway between two others, is repeated out past the screen's
// edge (see runLeft in picture.js). Each is [where the drawing is cut, where
// the copies turn back], in columns.
const GATE_RUN = [72, 184]; // the gate, running off to the left
const FENCE_RUN = [201, 71]; // the fence, running off to the right

const HOLD = 260; // after a tap, how long the arrow shows before it all goes

// The sign: its nail goes in the fence's top rail (NAIL, in px of the fence's
// picture), and in px of the sign's own picture (8 px of paper round it, as
// tools/make-hub.mjs draws it), the nail and the face of the board.
const NAIL = [80, 94];
const SIGN = { nail: [78, 13] };
const SWING = { kick: 0.13, nudge: 0.035, every: [6, 10] }; // how far it swings when wanted, and by itself, and how often

export class Intro extends Scene {
  constructor(root, { onEnter }) {
    super(root);
    this.onEnter = onEnter;
    this.door = root.querySelector('.door');
    this.signBtn = root.querySelector('.sign');
    // a poem on a note pinned under the sign
    this.poem = new PoemNote(root.querySelector('.gate-note'), root.querySelector('.gate-poem'), { still: () => this.still });
    this.reader = root.querySelector('.reader');
    this.sheet = this.reader.querySelector('.reader-sheet');
    this.closeBtn = this.reader.querySelector('.reader-close');
    this.hovering = false;
    this.focused = false;
    this.wanted = false; // the sign: hovered or focused
    this.swing = { at: -Infinity, amp: 0 }; // its last push: when (s), how hard
    this.nextNudge = 3;
    this.reading = false;
    this.#bind();
    this.boot();
  }

  async loadPictures() {
    [this.gateDrawing, this.fenceDrawing, this.arrow, this.sign] = await Promise.all([
      loadPicture('img/gate@2x.png'),
      loadPicture('img/fence@2x.png'),
      loadPicture('img/arrow@2x.png'),
      loadPicture('img/sign@2x.png'),
    ]);
  }

  // without the gate there's no way in to show: straight to the garden
  failed() {
    this.onEnter();
  }

  get pieces() {
    return [this.left, this.right, this.arrow, this.sign];
  }

  // the arrow is showing in the gap
  get up() {
    return this.state === 'leaving' || this.state === 'withering' || this.hovering || this.focused;
  }

  #bind() {
    const door = this.door;
    // touch has no hover: a tap shows the arrow and then goes in
    door.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') this.hovering = true;
    });
    door.addEventListener('pointerleave', () => (this.hovering = false));
    door.addEventListener('focus', () => (this.focused = door.matches(':focus-visible')));
    door.addEventListener('blur', () => (this.focused = false));
    door.addEventListener('click', () => {
      if (this.isHere) this.onEnter();
    });

    // the sign: wanted, it swings; pressed, it opens
    const sign = this.signBtn;
    const want = (on) => {
      if (on && !this.wanted) this.#push(SWING.kick);
      this.wanted = on;
    };
    sign.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && want(true));
    sign.addEventListener('pointerleave', () => want(false));
    sign.addEventListener('focus', () => want(sign.matches(':focus-visible')));
    sign.addEventListener('blur', () => want(false));
    sign.addEventListener('click', () => this.read());

    this.closeBtn.addEventListener('click', () => this.putBack());
    // the board is a pop-up: pressing round it hangs the sign back up too
    this.reader.addEventListener('click', (e) => {
      if (e.target === this.reader) this.putBack();
    });
    window.addEventListener('keydown', (e) => {
      if (this.isHere && this.reading && e.key === 'Escape') this.putBack();
    });
  }

  #push(amp) {
    this.swing = { at: performance.now() / 1000, amp };
  }

  changed() {
    this.poem.button.classList.toggle('shown', this.isHere);
    this.poem.button.inert = !this.isHere || this.reading;
    if (!this.isHere) this.poem.close({ now: true });
    this.door.setAttribute('aria-disabled', String(!this.isHere));
    // nothing to press while it's coming or going, or while the board is open
    this.door.inert = this.signBtn.inert = !this.isHere || this.reading;
    if (this.state === 'away') {
      this.hovering = this.focused = this.wanted = false;
      this.putBack({ now: true });
    }
    // back out at the gate by keyboard: on the gap, ready to go in again
    if (this.isHere && this.focusOnArrival) {
      this.focusOnArrival = false;
      this.door.focus({ preventScroll: true });
    }
  }

  show(opts = {}) {
    this.focusOnArrival = !opts.instant;
    return super.show(opts);
  }

  // Going in: already showing (the pointer was resting on it), go straight
  // away; otherwise let the arrow be seen for a moment first.
  hide(opts = {}) {
    super.hide({ hold: this.up ? 0 : HOLD, ...opts });
  }

  // ---------- the board ----------

  // Take the sign down and open it out as a board.
  read() {
    if (!this.isHere || this.reading) return;
    this.reading = true;
    this.wanted = false;
    this.changed();
    this.reader.hidden = false;
    this.root.classList.add('reading');
    this.flight?.cancel();
    this.flight = this.#fly(this.signBtn.getBoundingClientRect(), false);
    this.closeBtn.focus({ preventScroll: true });
  }

  // Close it up and hang it back on the fence.
  putBack({ now = false } = {}) {
    if (!this.reading) return;
    this.flight?.cancel();
    const done = () => {
      this.reading = false;
      this.reader.hidden = true;
      this.reader.classList.remove('closing');
      this.root.classList.remove('reading');
      this.flight = null;
      this.changed();
    };
    if (now) return done();
    this.flight = this.#fly(this.signBtn.getBoundingClientRect(), true);
    const back = () => {
      done();
      this.#push(SWING.kick * 0.7); // hung back up, it swings a little
      this.signBtn.focus({ preventScroll: true });
    };
    if (!this.flight) return back();
    this.reader.classList.add('closing');
    this.flight.onfinish = back;
  }

  // The board flies between the fence and the middle of the screen.
  #fly(sign, back) {
    if (this.still) return null;
    const a = this.sheet.getBoundingClientRect();
    const dx = sign.left + sign.width / 2 - (a.left + a.width / 2);
    const dy = sign.top + sign.height / 2 - (a.top + a.height / 2);
    const k = Math.max(0.05, sign.width / a.width);
    const small = { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(-4deg)`, opacity: 0.6 };
    const big = { transform: 'none', opacity: 1 };
    return this.sheet.animate(back ? [big, small] : [small, big], {
      duration: back ? 360 : 460,
      easing: back ? 'cubic-bezier(.55,0,.75,.2)' : 'cubic-bezier(.2,.8,.2,1)',
      fill: 'both',
    });
  }

  // ---------- layout ----------

  layout(w, h) {
    const sceneH = Math.max(this.gateDrawing.h, this.fenceDrawing.h);
    const m = 16;
    // as big as the garden draws its flowers, as long as it fits the height and
    // the open gate, the gap and a bit of fence past it fit the width
    const s = Math.min(artScale(w, h), (h * 0.86) / sceneH, (w - 2 * m) / (GATE_LEAF + GAP + FENCE_SHOWN));
    // the gap a little right of the middle, as in the sketch
    let gap = w * 0.57 - (GAP * s) / 2;
    gap = Math.min(w - m - (GAP + FENCE_SHOWN) * s, Math.max(m + GATE_LEAF * s, gap));

    this.s = s;
    this.at = { gap, top: Math.round((h - sceneH * s) / 2) };
    Object.assign(this.door.style, {
      left: `${gap - 4}px`,
      top: `${this.at.top + DOOR[0] * s}px`,
      width: `${GAP * s + 8}px`,
      height: `${(DOOR[1] - DOOR[0]) * s}px`,
    });

    // the sign, on its nail in the fence's top rail, and its button over it,
    // swinging from the nail with it
    const nail = { x: Math.round(gap + (GAP + NAIL[0]) * s), y: Math.round(this.at.top + NAIL[1] * s) };
    this.nail = nail;
    const sign = this.sign;
    const [nx, ny] = SIGN.nail;
    Object.assign(this.signBtn.style, {
      left: `${nail.x - nx * s}px`,
      top: `${nail.y - ny * s}px`,
      width: `${sign.w * s}px`,
      height: `${sign.h * s}px`,
      transformOrigin: `${nx * s}px ${ny * s}px`,
    });
    // the poem's note, pinned to the fence right of the sign (or under it,
    // where the screen ends too soon)
    const nw = Math.max(46, 64 * s); // (big enough to press on a phone)
    const right = nail.x - nx * s + sign.w * s;
    const beside = w - right > nw + 28;
    Object.assign(this.poem.button.style, {
      left: `${Math.round(beside ? right + 18 * s : right - nw - 6 * s)}px`,
      top: `${Math.round(nail.y - ny * s + (beside ? sign.h * s * 0.3 : sign.h * s + 10 * s))}px`,
      width: `${Math.round(nw)}px`,
      height: `${Math.round(nw * 132 / 140)}px`,
    });
    this.#runFence();
  }

  // Make sure the fence reaches past both edges of the screen, growing it if a
  // bigger screen needs more (it never shrinks; the rest is just off screen).
  // Not while it's coming or going: the pieces would change under it.
  #runFence() {
    if (this.left && this.state !== 'here' && this.state !== 'away') return;
    const { s, at, w } = this;
    const spare = 64; // a little more than needed, so small resizes don't rebuild it

    const gate = this.gateDrawing;
    const [gCut, gTurn] = GATE_RUN;
    const needL = Math.max(0, Math.ceil(at.gap / s) - (gate.w - gCut) + 8);
    if (!this.left || this.moreLeft < needL) {
      this.moreLeft = needL + spare;
      this.left = runLeft(gate, gCut, gTurn, this.moreLeft);
    }

    const fence = this.fenceDrawing;
    const [fCut, fTurn] = FENCE_RUN;
    const needR = Math.max(0, Math.ceil((w - at.gap) / s) - GAP - (fCut + 1) + 8);
    if (!this.right || this.moreRight < needR) {
      this.moreRight = needR + spare;
      this.right = runRight(fence, fCut, fTurn, this.moreRight);
    }
  }

  // ---------- frames ----------

  draw(ctx, t) {
    const { s, at, arrow } = this;
    const put = (pic, x, y) => ctx.drawImage(pic.canvas, Math.round(x), Math.round(y), pic.w * s, pic.h * s);
    put(this.left, at.gap - this.left.w * s, at.top);
    put(this.right, at.gap + GAP * s, at.top);
    this.#drawSign(ctx, t);
    if (!this.up) return;

    // the arrow stands in the middle of the gap like a sprout, swaying a little
    const shear = this.still ? 0 : Math.sin(t * 0.85) * 0.03 + Math.sin(t * 1.9) * 0.0075;
    ctx.save();
    ctx.translate(Math.round(at.gap + (GAP * s) / 2), Math.round(at.top + GROUND * s));
    ctx.transform(1, 0, shear, 1, 0, 0);
    ctx.drawImage(arrow.canvas, Math.round((-arrow.w * s) / 2), Math.round(-arrow.h * s), arrow.w * s, arrow.h * s);
    ctx.restore();
  }

  // The sign swings from its nail: pushed when it's wanted (and again while
  // it is, as the swing dies down), and now and then a little by itself, so
  // it catches the eye. While the board's open it's off the fence: it's the
  // board.
  #drawSign(ctx, t) {
    const dt = this.lastT == null ? 0 : Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    const { s, nail, sign } = this;
    const since = t - this.swing.at;
    if (this.isHere && !this.reading && !this.still) {
      if (this.wanted && since > 2.2) this.#push(SWING.kick * 0.6);
      this.nextNudge -= dt;
      if (this.nextNudge <= 0) {
        this.nextNudge = SWING.every[0] + Math.random() * (SWING.every[1] - SWING.every[0]);
        if (!this.wanted && since > 3) this.#push(SWING.nudge);
      }
    }
    const angle = this.still ? 0 : this.swing.amp * Math.exp(-since * 1.5) * Math.sin(since * 5.4);
    this.signBtn.style.transform = `rotate(${angle.toFixed(4)}rad)`;
    if (this.reading) return;

    const [nx, ny] = SIGN.nail;
    ctx.save();
    ctx.translate(nail.x, nail.y);
    ctx.rotate(angle);
    ctx.drawImage(sign.canvas, Math.round(-nx * s), Math.round(-ny * s), sign.w * s, sign.h * s);
    ctx.restore();
  }
}
