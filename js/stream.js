// The lake's camera, for everyone. One browser shares its camera (ticked in
// dev mode, settings.lakeShare), and everyone else at the lake sees it in the
// water, wherever they are.
//
// It goes as small still pictures, a few a second, through the room itself:
// the sharer's playhtml presence carries the latest one, and presence is never
// stored and goes when its owner does. So the picture reaches everyone the
// garden reaches, whatever their network, with nothing else to sign up to.
// (Live video between browsers needs a relay server for networks that won't
// let two browsers meet, and the free one we tried is gone.)
//
// playhtml takes 4 KB at most for each value in a presence, and 16 KB for all
// of one visitor's together. So each picture is cut into STRIPS across, each
// a picture of its own in a value of its own, and made to fit: as fine as it
// can be, then smaller, until every strip does. The water shows it in big
// pixels, like the garden's grain.
//
// Everyone in the room is sent every picture, so they're only sent while
// someone is at the lake to see them: each one watching says so in their own
// presence.

const KEY = 'lake'; // the sharer's: { at: since when }
const STRIPS = 3;
const STRIP_KEYS = Array.from({ length: STRIPS }, (_, i) => `lake${i}`); // each strip, as a data: URL
const WATCHING = 'lakeWatch'; // a watcher's: true
const EVERY_MS = 250; // a picture this often, at most (4 a second)
const BUDGET = 3800; // characters a strip may take (under 4 KB, three under 16 KB with the rest)
const WIDTH = { most: 384, least: 96 }; // px across a picture
const QUALITY = { most: 0.7, least: 0.15 };
const FAIR = 0.3; // the quality kept, while a picture can still get smaller instead
const ANNOUNCE_MS = 10000; // how often a sharer says again that it's sharing, in case it was missed

// How sharing our camera is going, in words, for the dev panel.
const sharing = { camera: 'off', link: 'not sharing', watching: 0, px: 0 };
export function sharingStatus() {
  const camera = sharing.camera === 'on' ? 'camera on' : `camera ${sharing.camera}`;
  let link = sharing.link;
  if (link === 'sharing') {
    link = sharing.watching
      ? `sharing with ${sharing.watching} at the lake, pictures ${sharing.px} px across`
      : 'sharing, nobody at the lake (no pictures sent)';
  }
  return `${camera} · ${link}`;
}
const said = (link) => {
  if (sharing.link === link) return;
  sharing.link = link;
  console.info(`[lake] ${link}`);
};

export class LakeStream {
  constructor() {
    this.people = null; // playhtml.people, once we're in the room
    this.ready = []; // waiting for the room
    this.canvas = document.createElement('canvas'); // a picture, for cutting into strips
    this.ctx = this.canvas.getContext('2d');
    this.strip = document.createElement('canvas'); // one strip of it
    this.stripCtx = this.strip.getContext('2d');
    this.width = 256; // what the last picture fitted at
    this.quality = 0.5;
  }

  // We're in the room (js/main.js).
  useRoom(people) {
    this.people = people;
    for (const fn of this.ready.splice(0)) fn();
  }

  #once(fn) {
    if (this.people) fn();
    else this.ready.push(fn);
  }

  #set(key, value) {
    try {
      this.people?.setMyPresence(key, value);
    } catch {
      /* the room isn't there right now */
    }
  }

  // What our own camera's doing (js/lake.js), for sharingStatus().
  set cameraState(state) {
    sharing.camera = state;
  }

  // ---------- sharing our camera ----------

  // Share what this <video> (our camera) shows, until unshare().
  share(video) {
    if (this.shared === video) return;
    this.unshare();
    this.shared = video;
    const turn = (this.shareTurn = (this.shareTurn || 0) + 1);
    said(this.people ? 'sharing' : 'waiting for the shared garden');
    this.#once(() => {
      if (turn !== this.shareTurn) return;
      const since = Date.now();
      let watchers = 0;
      let announced = 0;
      const sent = []; // the strips last sent
      this.stopCounting = this.people.onChange([WATCHING], (everyone) => {
        watchers = everyone.filter((p) => !p.isMe && p.presence?.[WATCHING]).length;
        sharing.watching = watchers;
      });
      said('sharing');
      const tick = () => {
        if (turn !== this.shareTurn) return;
        const now = Date.now();
        if (now - announced > ANNOUNCE_MS) {
          announced = now;
          this.#set(KEY, { at: since });
        }
        const strips = watchers ? this.#picture(video) : null;
        if (!strips) return;
        strips.forEach((s, i) => {
          if (s === sent[i]) return;
          sent[i] = s;
          this.#set(STRIP_KEYS[i], s);
        });
        sharing.px = this.canvas.width;
      };
      tick();
      this.sending = setInterval(tick, EVERY_MS);
    });
  }

  // The video's picture now, as STRIPS data: URLs small enough to send (or
  // null if it hasn't a picture yet). It starts from how the last one fitted,
  // and finds its way: coarser or smaller when a strip's too big, finer or
  // bigger when there's room (a still scene packs smaller than a busy one).
  #picture(video) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh || video.readyState < 2) return null;
    const { canvas, ctx, strip, stripCtx } = this;
    const encode = () => {
      canvas.width = this.width;
      canvas.height = Math.round((this.width * vh) / vw);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const out = [];
      for (let i = 0; i < STRIPS; i++) {
        const y0 = Math.round((i * canvas.height) / STRIPS);
        const y1 = Math.round(((i + 1) * canvas.height) / STRIPS);
        strip.width = canvas.width;
        strip.height = y1 - y0;
        stripCtx.drawImage(canvas, 0, y0, canvas.width, y1 - y0, 0, 0, canvas.width, y1 - y0);
        const webp = strip.toDataURL('image/webp', this.quality);
        out.push(webp.startsWith('data:image/webp') ? webp : strip.toDataURL('image/jpeg', this.quality));
      }
      return out;
    };
    for (let tries = 0; tries < 14; tries++) {
      const strips = encode();
      const biggest = Math.max(...strips.map((s) => s.length));
      // More pixels matter more than finer ones (the water shows them big
      // anyway), so quality only goes below FAIR once it's as small as it gets.
      if (biggest <= BUDGET) {
        // room to spare: a little finer next time
        if (biggest < BUDGET * 0.75) {
          if (this.quality < FAIR) this.quality = Math.min(FAIR, this.quality + 0.05);
          else if (this.width < WIDTH.most) this.width = Math.min(WIDTH.most, Math.round(this.width * 1.08));
          else this.quality = Math.min(QUALITY.most, this.quality + 0.05);
        }
        return strips;
      }
      if (this.quality > FAIR) this.quality = Math.max(FAIR, this.quality - 0.1);
      else if (this.width > WIDTH.least) this.width = Math.max(WIDTH.least, Math.round(this.width * 0.88));
      else if (this.quality > QUALITY.least) this.quality = Math.max(QUALITY.least, this.quality - 0.05);
      else return null;
    }
    return null;
  }

  unshare() {
    if (!this.shared) return;
    this.shared = null;
    this.shareTurn = (this.shareTurn || 0) + 1;
    clearInterval(this.sending);
    this.stopCounting?.();
    this.stopCounting = null;
    sharing.watching = 0;
    said('not sharing');
    this.#set(KEY, null);
    for (const k of STRIP_KEYS) this.#set(k, null);
  }

  // ---------- watching someone else's ----------

  // Watch whoever's sharing. onState(state, picture): 'waiting' (sharing, but
  // no picture yet), 'on' (with a canvas holding the latest picture),
  // 'resting' (nobody's sharing). Until unwatch().
  watch(onState) {
    this.unwatch();
    this.onState = onState;
    onState('waiting');
    const turn = (this.watchTurn = (this.watchTurn || 0) + 1);
    const state = (s, picture) => turn === this.watchTurn && this.onState?.(s, picture);
    const picture = document.createElement('canvas'); // the strips, put together
    const pctx = picture.getContext('2d');
    const images = []; // the latest decoded image of each strip
    const shown = []; // and its data: URL
    let whose = null; // the sharer we're showing

    const put = () => {
      if (images.some((img) => !img)) return; // not every strip yet
      const w = images[0].naturalWidth;
      const hs = images.map((img) => Math.round((img.naturalHeight * w) / img.naturalWidth));
      const h = hs.reduce((a, b) => a + b, 0);
      if (picture.width !== w || picture.height !== h) Object.assign(picture, { width: w, height: h });
      let y = 0;
      images.forEach((img, i) => {
        pctx.drawImage(img, 0, y, w, hs[i]);
        y += hs[i];
      });
      state('on', picture);
    };

    this.#once(() => {
      if (turn !== this.watchTurn) return;
      this.#set(WATCHING, true);
      this.stopListening = this.people.onChange([KEY, ...STRIP_KEYS], (everyone) => {
        if (turn !== this.watchTurn) return;
        // the first to start sharing, if more than one does
        let best = null;
        for (const p of everyone) {
          const v = p.presence?.[KEY];
          if (p.isMe || !v || !Number.isFinite(v.at)) continue;
          if (!best || v.at < best.v.at) best = { p, v };
        }
        if (!best) {
          whose = null;
          images.length = shown.length = 0;
          shown.whole = '';
          return state('resting');
        }
        if (best.p.pid !== whose) {
          whose = best.p.pid;
          images.length = shown.length = 0;
          shown.whole = '';
          for (let i = 0; i < STRIPS; i++) images[i] = null;
          state('waiting');
        }
        // a sharer on an older copy of the site sends the whole picture in one
        const whole = best.v.f;
        if (typeof whole === 'string' && whole.startsWith('data:image/') && !best.p.presence?.[STRIP_KEYS[0]]) {
          if (whole === shown.whole) return;
          shown.whole = whole;
          const img = new Image();
          img.src = whole;
          img.decode().then(
            () => turn === this.watchTurn && shown.whole === whole && state('on', img),
            () => {},
          );
          return;
        }
        STRIP_KEYS.forEach((k, i) => {
          const f = best.p.presence?.[k];
          if (typeof f !== 'string' || !f.startsWith('data:image/') || f === shown[i]) return;
          shown[i] = f;
          const img = new Image();
          img.src = f;
          img.decode().then(
            () => {
              if (turn !== this.watchTurn || shown[i] !== f) return; // a newer one came meanwhile
              images[i] = img;
              put();
            },
            () => {},
          );
        });
      });
    });
  }

  unwatch() {
    if (!this.onState) return;
    this.watchTurn = (this.watchTurn || 0) + 1;
    this.stopListening?.();
    this.stopListening = null;
    this.onState = null;
    this.#set(WATCHING, null);
  }
}
