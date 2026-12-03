// Persistence. The garden is shared: everyone who opens the site sees the same
// flowers, kept in sync live through playhtml (https://playhtml.fun). If that
// can't be reached, the garden falls back to this browser's localStorage for
// the visit. The album is always this browser's own.

const KEY = 'grain-garden/v1';
const ALBUM_KEY = 'grain-garden/album/v1';

// Run-length encode a palette buffer: [value, run, value, run, ...] -> base64.
export function encode(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    const v = buf[i];
    let run = 1;
    while (i + run < buf.length && buf[i + run] === v && run < 255) run++;
    out.push(v, run);
    i += run;
  }
  let s = '';
  for (let k = 0; k < out.length; k++) s += String.fromCharCode(out[k]);
  return btoa(s);
}

export function decode(str, length) {
  const s = atob(str);
  const buf = new Uint8Array(length);
  let p = 0;
  for (let k = 0; k + 1 < s.length; k += 2) {
    const v = s.charCodeAt(k);
    const run = s.charCodeAt(k + 1);
    buf.fill(v, p, p + run);
    p += run;
  }
  return buf;
}

// A drawing only changes when its buffer is swapped for a new one, so each
// buffer is encoded once.
const encoded = new WeakMap();
function encodeOnce(buf) {
  let s = encoded.get(buf);
  if (s === undefined) encoded.set(buf, (s = encode(buf)));
  return s;
}

// A flower as it is stored.
function record(f, now) {
  return {
    id: f.id,
    nx: f.nx,
    ny: f.ny,
    colors: [...f.colors],
    seed: f.seed,
    bornAt: f.bornAt,
    // time spent being tended doesn't count toward withering
    tendedAt: f.pausedAt == null ? f.tendedAt : f.tendedAt + (now - f.pausedAt),
    pixels: encodeOnce(f.pixels),
  };
}

// ---------- the shared garden ----------

const PLAYHTML = 'https://unpkg.com/playhtml@2.17.0/dist/playhtml.browser.js';
// Everyone on the same site meets in this room (playhtml puts the site's
// address in front of it, so a copy running on localhost has a garden of its own).
const ROOM = 'grain-garden';
const JOIN_TIMEOUT_MS = 12000;
const FIELDS = ['nx', 'ny', 'colors', 'seed', 'tendedAt', 'bornAt', 'pixels'];
const DRAWING = new Set(['colors', 'seed', 'pixels']);

let channel = null; // { flowers: { id: record }, lifespanMin, seeded }
let known = new Map(); // id -> record, as the shared garden last had it
let knownLifespan = -1; // not heard yet: the first look always reports it

export const isShared = () => channel !== null;

const same = (a, b, k) => (k === 'colors' ? a.colors.join() === b.colors.join() : a[k] === b[k]);
const isHex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

// Anyone can write to the room, so only take what looks like a flower.
function valid(id, r) {
  return (
    r && typeof r === 'object' && r.id === id &&
    isNum(r.nx) && isNum(r.ny) && isNum(r.seed) && isNum(r.tendedAt) &&
    // flowers planted before they kept their birthday don't have one
    (r.bornAt === undefined || isNum(r.bornAt)) &&
    Array.isArray(r.colors) && r.colors.length > 0 && r.colors.length < 64 && r.colors.every(isHex) &&
    typeof r.pixels === 'string' && r.pixels.length < 200000
  );
}

// Decode a stored drawing, or null if it doesn't hold together.
export function decodeDrawing(r, length) {
  try {
    const pixels = decode(r.pixels, length);
    for (let i = 0; i < pixels.length; i++) if (pixels[i] > r.colors.length) return null;
    return pixels;
  } catch {
    return null;
  }
}

// What changed in the shared garden since we last looked.
function diff(data) {
  const flowers = (data && data.flowers) || {};
  const next = new Map();
  const changes = [];
  for (const [id, r] of Object.entries(flowers)) {
    if (!valid(id, r)) continue;
    next.set(id, r);
    const was = known.get(id);
    if (!was) {
      changes.push({ record: r, fields: null });
      continue;
    }
    const fields = FIELDS.filter((k) => !same(was, r, k));
    if (fields.length) changes.push({ record: r, fields: new Set(fields) });
  }
  const removed = [...known.keys()].filter((id) => !next.has(id));
  known = next;

  const lifespanMin = isNum(data?.lifespanMin) && data.lifespanMin > 0 ? data.lifespanMin : 0;
  const lifespanChanged = lifespanMin !== knownLifespan;
  knownLifespan = lifespanMin;

  return { changes, removed, lifespanMin, lifespanChanged };
}

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms));

// Join the shared garden. `onChange` hears about every change to it, ours
// included: { changes: [{ record, fields }], removed: [id], lifespanMin,
// lifespanChanged }, where `fields` is null for a flower it hasn't seen
// before, otherwise the set of fields that changed. Resolves to false if the
// garden can't be reached, and then nothing is shared for this visit.
export async function connect(onChange) {
  try {
    const join = (async () => {
      const { playhtml } = await import(PLAYHTML);
      playhtml.init({ room: ROOM });
      await playhtml.ready;
      return playhtml;
    })();
    const playhtml = await Promise.race([join, timeout(JOIN_TIMEOUT_MS)]);
    channel = playhtml.createPageData('garden', { flowers: {}, lifespanMin: 0, seeded: false });
  } catch (err) {
    console.warn('[garden] the shared garden is out of reach, this visit stays in this browser', err);
    return false;
  }
  const hear = (data) => {
    const d = diff(data);
    if (d.changes.length || d.removed.length || d.lifespanChanged) onChange(d);
  };
  channel.onUpdate(hear);
  hear(channel.getData());
  return true;
}

// The first visitor to a brand-new garden plants the starting flowers.
// Returns true once, to whoever should.
export function claimSeeding() {
  if (!channel) return false;
  const data = channel.getData();
  if (data.seeded) return false;
  channel.setData((d) => {
    d.seeded = true;
  });
  return Object.keys(data.flowers || {}).length === 0;
}

// Write only what is different from the shared garden as we last saw it: one
// person moving a flower doesn't overwrite another planting one. `lifespanMin`
// goes in the same change as the flowers it was rescaled with, so nobody sees
// one without the other.
function saveShared(flowers, { lifespanMin } = {}) {
  const now = Date.now();
  const writes = [];
  const seen = new Set();
  for (const f of flowers) {
    seen.add(f.id);
    const r = record(f, now);
    const was = known.get(f.id);
    if (!was) writes.push({ r, fields: null });
    else {
      const fields = FIELDS.filter((k) => !same(was, r, k));
      if (fields.length) writes.push({ r, fields });
    }
  }
  const gone = [...known.keys()].filter((id) => !seen.has(id));
  const lifespan = isNum(lifespanMin) && lifespanMin > 0 && lifespanMin !== knownLifespan ? lifespanMin : 0;
  if (!writes.length && !gone.length && !lifespan) return;

  for (const { r } of writes) known.set(r.id, r);
  for (const id of gone) known.delete(id);
  if (lifespan) knownLifespan = lifespan;

  channel.setData((d) => {
    if (!d.flowers) d.flowers = {};
    for (const { r, fields } of writes) {
      const there = d.flowers[r.id];
      if (!fields || !there) {
        d.flowers[r.id] = { ...r, colors: [...r.colors] };
        continue;
      }
      for (const k of fields) there[k] = k === 'colors' ? [...r.colors] : r[k];
    }
    for (const id of gone) delete d.flowers[id];
    if (lifespan) d.lifespanMin = lifespan;
  });
}

export const changesDrawing = (fields) => !fields || [...fields].some((k) => DRAWING.has(k));

// ---------- this browser's own ----------

// Returns null on a first visit (nothing stored yet), otherwise an array.
export function load(length) {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw == null) return null;
    return JSON.parse(raw).map((r) => ({ ...r, pixels: decode(r.pixels, length) }));
  } catch {
    return null;
  }
}

export function save(flowers, extra) {
  if (channel) {
    saveShared(flowers, extra);
    return;
  }
  try {
    const now = Date.now();
    localStorage.setItem(KEY, JSON.stringify(flowers.map((f) => record(f, now))));
  } catch {
    /* storage full or blocked: the garden still works for this visit */
  }
}

// The album: kept flowers, stored as they were (pixels stay encoded).
export function loadAlbum() {
  try {
    const list = JSON.parse(localStorage.getItem(ALBUM_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Returns false when the browser refuses (storage full or blocked).
export function saveAlbum(entries) {
  try {
    localStorage.setItem(ALBUM_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}
