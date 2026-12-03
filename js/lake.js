// The lake: a place of its own, where the stepping stones that run off the
// bottom of the garden lead. A sprayed lake as big as the screen, with reeds
// and stones round it (img/lake@2x.png, sprayed by tools/make-lake.mjs): a
// frame round its water, which is a camera. Whatever the camera sees is shown
// in the shape of the water, sprayed edge and all, and grows in and withers
// away grain by grain with the rest of the place (see scene.js). Until the
// camera's on, or if there isn't one, the water is just water. The curly vine
// coming up out of the bottom edge, in the corner the lake leaves empty, points
// the way back to the garden, as at the tree.
//
// The camera is one person's, shared with everyone (js/stream.js): the browser
// where "share this camera" is ticked in dev mode shows its own camera here
// (whichever one the browser picks, or the one chosen there, which is how a
// camera plugged in to that computer gets shown) and sends it to everyone else
// at the lake, live. It's only on while that browser is at the lake. Everyone
// else's own camera is never asked for.

import { artScale } from './config.js';
import { loadPicture } from './picture.js';
import { Scene } from './scene.js';
import { settings, onSettings } from './settings.js';

// The water is drawn on a picture of its own the same size as the lake's, so
// the two lie on top of each other.
//
// The vine, as at the tree (js/tree.js): where it comes out of the ground (the
// screen's bottom edge), its stem's foot there, and the tip of its arrowhead.
const VINE_GROUND = 86;
const VINE_FOOT = 132;
const VINE_TIP = 14;

// What the water says while the camera isn't showing.
const SAYS = {
  starting: 'looking for a camera…',
  denied: 'the lake needs the camera: allow it next to the address bar',
  none: 'no camera here',
  insecure: 'the camera only works on https or localhost',
  unsupported: "this browser can't show a camera",
  lost: 'the camera went away',
  broken: "the camera wouldn't start",
  // someone else's, shared
  waiting: 'looking across the water…',
  resting: 'the lake is resting: nobody is sharing a camera right now',
};

// ---------- the camera ----------

class Camera {
  constructor(video, onChange) {
    this.video = video;
    this.onChange = onChange;
    this.stream = null;
    this.state = 'off'; // off → starting → on, or one of the troubles in SAYS
    this.turn = 0; // each start gets a number, so one that's been stopped meanwhile knows
  }

  get showing() {
    return this.state === 'on' && this.video.readyState >= 2 && this.video.videoWidth > 0;
  }

  get picture() {
    return { frame: this.video, w: this.video.videoWidth, h: this.video.videoHeight };
  }

  async start() {
    if (this.stream || this.state === 'starting') return;
    const turn = ++this.turn;
    if (!navigator.mediaDevices?.getUserMedia) return this.#set(window.isSecureContext ? 'unsupported' : 'insecure');
    this.#set('starting');
    let stream;
    try {
      stream = await this.#open(settings.lakeCamera);
    } catch (err) {
      // the camera picked in dev mode isn't plugged in: take whichever there is
      if (settings.lakeCamera && ['NotFoundError', 'OverconstrainedError'].includes(err.name)) {
        try {
          stream = await this.#open('');
        } catch (again) {
          err = again;
        }
      }
      if (!stream) {
        if (turn === this.turn) this.#set(err.name === 'NotAllowedError' ? 'denied' : err.name === 'NotFoundError' ? 'none' : 'broken');
        return;
      }
    }
    if (turn !== this.turn) {
      // left the lake while the camera was waking up
      for (const t of stream.getTracks()) t.stop();
      return;
    }
    this.stream = stream;
    this.video.srcObject = stream;
    // unplugged while it's showing
    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (turn === this.turn) this.stop('lost');
    });
    try {
      await this.video.play();
    } catch {
      /* it's muted, so it plays by itself; this only fails if stopped meanwhile */
    }
    if (turn === this.turn) this.#set('on');
  }

  #open(id) {
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { ...(id ? { deviceId: { exact: id } } : {}), width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  }

  stop(state = 'off') {
    this.turn++;
    for (const t of this.stream?.getTracks() || []) t.stop();
    this.stream = null;
    this.video.srcObject = null;
    this.#set(state);
  }

  #set(state) {
    this.state = state;
    this.#keepAwake();
    this.onChange();
  }

  // While the camera's showing, the screen stays on: the lake can be left
  // open as a window onto wherever the camera's pointed. (The browser lets go
  // by itself when the tab's hidden, and the camera stops then anyway.)
  async #keepAwake() {
    if (this.state !== 'on') {
      this.awake?.release().catch(() => {});
      this.awake = null;
      return;
    }
    if (this.awake || !navigator.wakeLock) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (this.state === 'on' && !this.awake) this.awake = lock;
      else lock.release().catch(() => {});
    } catch {
      /* not allowed just now (a battery saver, say): the screen sleeps as usual */
    }
  }
}

// The camera someone else is sharing (js/stream.js): the latest of the
// pictures it sends, shown the same way.
class Remote {
  constructor(link, onChange) {
    this.link = link;
    this.onChange = onChange;
    this.image = null;
    this.state = 'off'; // off → waiting → on, or resting
  }

  get showing() {
    return this.state === 'on' && !!this.image;
  }

  // what to draw, and its size
  get picture() {
    return { frame: this.image, w: this.image.naturalWidth, h: this.image.naturalHeight };
  }

  start() {
    if (this.state !== 'off') return;
    this.link.watch((state, image) => {
      this.image = state === 'on' ? image : null;
      if (state !== this.state) this.#set(state);
    });
  }

  stop() {
    this.link.unwatch();
    this.image = null;
    this.#set('off');
  }

  #set(state) {
    this.state = state;
    this.onChange();
  }
}

// ---------- the place ----------

export class LakeScene extends Scene {
  // stream: the camera shared between everyone (js/stream.js)
  constructor(root, { onBack, stream }) {
    super(root);
    this.onBack = onBack;
    this.way = root.querySelector('.way');
    this.ui = root.querySelector('.lake-ui');
    this.says = root.querySelector('.lake-status');
    this.stream = stream;
    this.camera = new Camera(root.querySelector('.lake-cam'), () => {
      // ours, once it's showing, goes to everyone if it's to be shared
      if (this.camera.state === 'on' && settings.lakeShare) stream.share(this.camera.video);
      else stream.unshare();
      stream.cameraState = this.camera.state;
      this.#say();
    });
    this.remote = new Remote(stream, () => this.#say());
    this.hover = false;
    this.#bind();
    this.boot();
    this.#settle();
  }

  async loadPictures() {
    [this.lake, this.water, this.vine] = await Promise.all([
      loadPicture('img/lake@2x.png'),
      loadPicture('img/lake-water@2x.png'),
      loadPicture('img/vine@2x.png'),
    ]);
    // the camera's picture, cut to the water's shape, at the water's pixels
    this.cam = document.createElement('canvas');
    this.cam.width = this.water.pw;
    this.cam.height = this.water.ph;
    this.camCtx = this.cam.getContext('2d');
  }

  get pieces() {
    return [this.water, this.lake, this.vine];
  }

  // Somewhere to be: the camera's wanted while the place is coming or here,
  // and the tab's showing.
  get #wanted() {
    return (this.state === 'growing' || this.isHere) && !document.hidden;
  }

  // Where the water's picture comes from: our own camera if we're the one
  // sharing it, else the one being shared.
  get source() {
    return settings.lakeShare ? this.camera : this.remote;
  }

  // What should be running. Our own camera, if we're sharing it, runs as long
  // as this page is open: wherever we are on the site, and in a tab at the
  // back, so the others go on seeing it. Anyone else's is only watched while
  // we're at the lake and looking.
  #settle() {
    const off = (src) => src.state !== 'off' && src.stop();
    if (settings.lakeShare) {
      off(this.remote);
      this.camera.start();
    } else {
      off(this.camera);
      if (this.#wanted) this.remote.start();
      else off(this.remote);
    }
  }

  #bind() {
    // hovering a pointer or a keyboard focus both count, as at the tree
    this.way.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') this.hover = true;
    });
    this.way.addEventListener('pointerleave', () => (this.hover = false));
    this.way.addEventListener('focus', () => (this.hover = this.way.matches(':focus-visible')));
    this.way.addEventListener('blur', () => (this.hover = false));
    this.way.addEventListener('click', () => this.isHere && this.onBack());
    window.addEventListener('keydown', (e) => {
      if (this.isHere && e.key === 'Escape' && !e.target.closest?.('#dev')) this.onBack();
    });
    // nobody's looking (another tab, a closed laptop): only a shared camera stays on
    document.addEventListener('visibilitychange', () => this.#settle());
    // sharing ours switched on or off, or another camera picked, in dev mode
    let was = [settings.lakeCamera, settings.lakeShare];
    onSettings(() => {
      const now = [settings.lakeCamera, settings.lakeShare];
      if (now[0] === was[0] && now[1] === was[1]) return;
      if (now[0] !== was[0] && this.camera.state !== 'off') this.camera.stop();
      was = now;
      this.#settle();
    });
  }

  show(opts = {}) {
    this.focusOnArrival = !opts.instant;
    const shown = super.show(opts);
    if (shown) this.#settle();
    return shown;
  }

  changed() {
    this.ui.inert = !this.isHere;
    if (this.state === 'away') {
      this.hover = false;
      this.#settle();
    }
    // arriving by keyboard: start on the way back, the only thing to press
    if (this.isHere && this.focusOnArrival) {
      this.focusOnArrival = false;
      this.way.focus({ preventScroll: true });
    }
    this.#say();
  }

  // Words over the water while the camera isn't showing (none while coming
  // or going, or once it's on).
  #say() {
    const { state } = this.source;
    this.says.textContent = this.isHere && state !== 'on' && state !== 'off' ? SAYS[state] || '' : '';
  }

  // ---------- layout ----------

  layout(w, h) {
    // The water as big as the screen lets it be, in the middle, with just
    // room round it for the shore: the lake is a frame round the camera, and
    // its reeds and stones run off the edges. (It's sprayed big, so its grain
    // stays about as fine as the garden's.) In px of the picture: the water,
    // and how far the shore reaches out past it.
    const f = this.water.fine;
    const [x0, y0, x1, y1] = this.water.box.map((v) => v / f);
    const SHORE = 10;
    const s = Math.min(w / (x1 - x0 + 2 * SHORE), h / (y1 - y0 + 2 * SHORE));
    this.s = s;
    const mid = { x: ((x0 + x1) / 2) * s, y: ((y0 + y1) / 2) * s };
    this.at = { x: Math.round(w / 2 - mid.x), y: Math.round(h / 2 - mid.y) };

    // the words go in the middle of the water
    Object.assign(this.says.style, {
      left: `${w / 2}px`,
      top: `${h / 2}px`,
      width: `${(x1 - x0) * s * 0.6}px`,
    });

    // the way back: the vine comes up out of the bottom edge, as at the tree,
    // at the garden's size (vs), in the corner the round lake leaves empty
    const vine = this.vine;
    const vs = Math.min(artScale(w, h), w / (vine.w * 2.5));
    const left = Math.round(Math.max(12, w * 0.02) - VINE_TIP * vs);
    const top = Math.round(h - VINE_GROUND * vs);
    this.vineAt = { vs, foot: { x: Math.round(left + VINE_FOOT * vs), y: h } };
    const vx = Math.max(0, left + 4 * vs);
    Object.assign(this.way.style, {
      left: `${vx}px`,
      top: `${top + 4 * vs}px`,
      width: `${Math.min(w, left + (vine.w - 4) * vs) - vx}px`,
      height: `${h - top - 4 * vs}px`,
    });
  }

  // ---------- frames ----------

  // The camera's picture made to fill the water (cut, not squashed), mirrored
  // if it's a camera facing you, and kept only where there's water: as the
  // water withers or grows grain by grain, so does what the camera shows.
  #camFrame() {
    const { cam, camCtx: c, water } = this;
    const { frame, w: vw, h: vh } = this.source.picture;
    const [x0, y0, x1, y1] = water.box;
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    const k = Math.max(bw / vw, bh / vh);
    const dw = vw * k;
    const dh = vh * k;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, cam.width, cam.height);
    c.save();
    if (settings.lakeMirror && this.source === this.camera) {
      c.translate(x0 + bw / 2, 0);
      c.scale(-1, 1);
      c.translate(-(x0 + bw / 2), 0);
    }
    // someone else's comes small: shown in big square pixels, like the garden's grain
    c.imageSmoothingEnabled = this.source === this.camera;
    c.drawImage(frame, x0 + (bw - dw) / 2, y0 + (bh - dh) / 2, dw, dh);
    c.restore();
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(water.canvas, 0, 0);
    c.globalCompositeOperation = 'source-over';
    return cam;
  }

  draw(ctx, t) {
    const { s, at, water } = this;
    const put = (pic, x, y) => ctx.drawImage(pic.canvas, Math.round(x), Math.round(y), pic.w * s, pic.h * s);
    if (this.source.showing) ctx.drawImage(this.#camFrame(), at.x, at.y, water.w * s, water.h * s);
    else put(water, at.x, at.y);
    put(this.lake, at.x, at.y);

    // the vine pointing back to the garden, swaying from where it comes out
    // of the ground, more when wanted
    const amp = this.still ? 0 : this.hover ? 0.07 : 0.015;
    const lean = Math.sin(t * (this.hover ? 2.4 : 0.8)) * amp;
    const { vs, foot } = this.vineAt;
    ctx.save();
    ctx.translate(foot.x, foot.y);
    ctx.transform(1, 0, lean, 1, 0, 0);
    ctx.drawImage(this.vine.canvas, Math.round(-VINE_FOOT * vs), Math.round(-VINE_GROUND * vs), this.vine.w * vs, this.vine.h * vs);
    ctx.restore();
  }
}
