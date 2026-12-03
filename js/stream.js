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
// Everyone in the room is sent every picture, so they're only sent while
// someone is at the lake to see them: each one watching says so in their own
// presence.

const KEY = 'lake'; // the sharer's: { at: since when, f: the latest picture, as a data: URL }
const WATCHING = 'lakeWatch'; // a watcher's: true
const EVERY_MS = 250; // a picture this often, at most (4 a second)
// playhtml takes presence values of 4 KB at most, so each picture is made to
// fit: as fine as it can be, then smaller, until it does. The water shows it
// in big pixels, like the garden's grain.
const BUDGET = 3900; // characters of picture, leaving room for the rest of the value
const WIDTH = { most: 192, least: 64 }; // px across a picture
const QUALITY = { most: 0.7, least: 0.15 };
const ANNOUNCE_MS = 10000; // how often a sharer with nobody watching says it's still sharing
const STALE_MS = 8000; // a sharer we've had no picture from for this long has stopped showing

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
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.width = WIDTH.most; // what the last picture fitted at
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
      this.stopCounting = this.people.onChange([WATCHING], (everyone) => {
        watchers = everyone.filter((p) => !p.isMe && p.presence?.[WATCHING]).length;
        sharing.watching = watchers;
      });
      said('sharing');
      const tick = () => {
        if (turn !== this.shareTurn) return;
        const now = Date.now();
        const f = watchers ? this.#picture(video) : null;
        if (f) {
          this.#set(KEY, { at: since, f });
          sharing.px = this.canvas.width;
        } else if (now - announced > ANNOUNCE_MS) {
          // nobody's looking: just say we're here
          announced = now;
          this.#set(KEY, { at: since });
        }
      };
      tick();
      this.sending = setInterval(tick, EVERY_MS);
    });
  }

  // The video's picture now, small enough to send, as a data: URL (or null
  // if it hasn't one yet). It starts from how the last one fitted, and finds
  // its way: coarser or smaller when it's too big, finer or bigger when
  // there's room (a still scene packs smaller than a busy one).
  #picture(video) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh || video.readyState < 2) return null;
    const { canvas, ctx } = this;
    const encode = () => {
      canvas.width = this.width;
      canvas.height = Math.round((this.width * vh) / vw);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const webp = canvas.toDataURL('image/webp', this.quality);
      return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', this.quality);
    };
    for (let tries = 0; tries < 12; tries++) {
      const f = encode();
      if (f.length <= BUDGET) {
        // room to spare: a little finer next time
        if (f.length < BUDGET * 0.7) {
          if (this.quality < QUALITY.most) this.quality = Math.min(QUALITY.most, this.quality + 0.05);
          else if (this.width < WIDTH.most) this.width = Math.min(WIDTH.most, Math.round(this.width * 1.1));
        }
        return f;
      }
      if (this.quality > QUALITY.least) this.quality = Math.max(QUALITY.least, this.quality - 0.1);
      else if (this.width > WIDTH.least) this.width = Math.max(WIDTH.least, Math.round(this.width * 0.85));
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
  }

  // ---------- watching someone else's ----------

  // Watch whoever's sharing. onState(state, image): 'waiting' (sharing, but no
  // picture yet), 'on' (with the latest picture, decoded), 'resting' (nobody's
  // sharing). Until unwatch().
  watch(onState) {
    this.unwatch();
    this.onState = onState;
    onState('waiting');
    const turn = (this.watchTurn = (this.watchTurn || 0) + 1);
    let shown = ''; // the picture we last showed
    let lastAt = 0; // when it came
    const state = (s, image) => turn === this.watchTurn && this.onState?.(s, image);
    this.#once(() => {
      if (turn !== this.watchTurn) return;
      this.#set(WATCHING, true);
      this.stopListening = this.people.onChange([KEY], (everyone) => {
        if (turn !== this.watchTurn) return;
        // the first to start sharing, if more than one does
        let best = null;
        for (const p of everyone) {
          const v = p.presence?.[KEY];
          if (p.isMe || !v || !Number.isFinite(v.at)) continue;
          if (!best || v.at < best.at) best = v;
        }
        if (!best) {
          shown = '';
          return state('resting');
        }
        const f = typeof best.f === 'string' && best.f.startsWith('data:image/') ? best.f : null;
        if (!f) return Date.now() - lastAt > STALE_MS && state('waiting');
        if (f === shown) return;
        shown = f;
        const img = new Image();
        img.src = f;
        img.decode().then(
          () => {
            if (shown !== f) return; // a newer one came meanwhile
            lastAt = Date.now();
            state('on', img);
          },
          () => {},
        );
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
