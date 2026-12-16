import { ART, DETAIL, toRgbTable, toNeon } from './config.js';
import * as store from './store.js';
import { settings, onSettings } from './settings.js';
import { drawFrame, drawTab, drawFolder, drawSpine, frameInset } from './deco.js';
import { weekOf, themeOn, themeById, currentTheme } from './themes.js';
import { pastWeeks, drawStep, stepName, STEPS } from './weeks.js';

// The album: a book that opens over the garden, like a font's glyph viewer
// for the garden's flowers. Its pages show every flower in the garden right
// now, each standing on one ground line at one shared size, withering as it
// does out there. Hovering one (or pressing it, to keep it there) shows it big
// with how long it's been alive, how often and by how many people it's been
// redrawn, and the drawing it was planted as, like a polaroid taken that day.
// A shovel at the bottom digs the flower that's been pressed up out of the
// garden, for everyone (press it twice: it asks first).
//
// Two paper tabs stick out of the book's side: this week, and the weeks
// before, kept in folders. Opening a week shows its garden as a timelapse,
// morning and evening, monday to sunday, on a slider, and its flowers. The
// garden doesn't record its weeks yet: the ones there are made up
// (js/weeks.js), and dev mode can put them away.
//
// The pages are laid out one of three ways (dev mode, settings.albumLayout):
// an open spread (the flower on the left page, the garden's flowers on the
// right), a card (one big page, the flower on a card floating by it) or a
// specimen sheet (the flowers on top, the flower in a strip along the bottom).
//
// Flowers people used to pick from the garden with the studio's "keep" are
// still kept (in the room, js/shared.js, and a copy in each browser), shown
// as "picked" under the week they were drawn in.

// A kept flower as the room or this browser has it, checked; null if it's unreadable.
function entryOf(r) {
  if (!r || typeof r.id !== 'string' || typeof r.pixels !== 'string' || !Number.isFinite(r.keptAt)) return null;
  if (!Array.isArray(r.box) || r.box.length !== 4 || !r.box.every(Number.isInteger)) return null;
  if (!Array.isArray(r.colors) || !r.colors.every((c) => typeof c === 'string')) return null;
  // (flowers kept before the colours went neon are shown in neon too)
  const e = { id: r.id, keptAt: r.keptAt, colors: toNeon(r.colors), box: [...r.box], size: ART, pixels: r.pixels };
  // when it was drawn and for which week's prompt (flowers kept before the
  // album went weekly go under the week they were kept in)
  e.drawnAt = Number.isFinite(r.drawnAt) ? r.drawnAt : r.keptAt;
  if (typeof r.theme === 'string' && r.theme.length <= 32) e.theme = r.theme;
  // kept on a grid of another fineness (see DETAIL in js/config.js): resampled to this one
  const size = store.sizeOf(r);
  if (size !== ART) {
    const pixels = store.decodeGrid(r.pixels, size);
    e.box = boxOf(pixels);
    if (!e.box) return null;
    e.pixels = store.encode(pixels);
  }
  return e;
}

const dateLabel = (ms) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toLowerCase();

// "9 dec 14:02"
const momentLabel = (ms) => {
  const d = new Date(ms);
  return `${dateLabel(ms)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// What a week is called in the album: "this week", "last week", or its days,
// "7 – 13 dec" ("29 dec – 4 jan", with the year if it isn't this one).
function weekLabel(week, now = Date.now()) {
  const current = weekOf(now).index;
  if (week.index === current) return 'this week';
  if (week.index === current - 1) return 'last week';
  const a = week.monday;
  const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
  const month = (d) => d.toLocaleDateString('en-GB', { month: 'short' }).toLowerCase();
  const year = b.getFullYear() === new Date(now).getFullYear() ? '' : ` ${b.getFullYear()}`;
  const from = a.getMonth() === b.getMonth() ? `${a.getDate()}` : `${a.getDate()} ${month(a)}`;
  return `${from} – ${b.getDate()} ${month(b)}${year}`;
}

// The album's flowers week by week, newest week first, this week always
// there: [{ week, label, prompt, entries (newest first) }]. Weeks from before
// there were weekly prompts have none.
function weeksOf(entries, now = Date.now()) {
  const byWeek = new Map();
  const here = weekOf(now);
  byWeek.set(here.index, { week: here, entries: [] });
  for (const e of entries) {
    const week = weekOf(e.drawnAt);
    if (!byWeek.has(week.index)) byWeek.set(week.index, { week, entries: [] });
    byWeek.get(week.index).entries.push(e);
  }
  return [...byWeek.values()]
    .sort((a, b) => b.week.index - a.week.index)
    .map(({ week, entries }) => {
      // the prompt its flowers were drawn for, as they remember it
      const theme = themeById(entries.find((e) => e.theme)?.theme) || (week.index >= 0 ? themeOn(week.monday) : null);
      return { week, label: weekLabel(week, now), prompt: theme?.prompt ?? '', entries: entries.sort((a, b) => b.keptAt - a.keptAt || (a.id < b.id ? 1 : -1)) };
    });
}

// Bounding box of the drawn pixels: [x0, y0, x1, y1], or null if empty.
function boxOf(pixels) {
  let x0 = ART, y0 = ART, x1 = -1, y1 = -1;
  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue;
    const x = i % ART, y = (i / ART) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1, y1];
}

// A drawing, cropped to `box`, as ImageData.
function cropped(pixels, colors, [x0, y0, x1, y1]) {
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const rgb = toRgbTable(colors);
  const img = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = pixels[(y + y0) * ART + x + x0];
      if (!v) continue;
      const c = rgb[v];
      const j = (y * w + x) * 4;
      img.data[j] = c[0];
      img.data[j + 1] = c[1];
      img.data[j + 2] = c[2];
      img.data[j + 3] = 255;
    }
  }
  return img;
}

// A kept flower's drawing, cropped to its box, as ImageData.
const imageOf = (entry) => cropped(store.decode(entry.pixels, ART * ART), entry.colors, entry.box);

// A drawing whole, as it was drawn (nothing withered), cropped, in a canvas.
function drawingCanvas(pixels, colors) {
  const canvas = document.createElement('canvas');
  const box = boxOf(pixels);
  if (!box) return canvas;
  const img = cropped(pixels, colors, box);
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext('2d').putImageData(img, 0, 0);
  return canvas;
}

// ---------- flowers as glyphs ----------

// The box every flower of a set fits in, standing on one ground line, in art
// px: as wide as the widest one either side of its middle, as tall as the
// tallest above the ground, with a little room round them. Like a font's em.
function emOf(flowers, { tight = false } = {}) {
  let half = tight ? 0 : 36 * DETAIL;
  let top = tight ? 0 : 56 * DETAIL;
  for (const f of flowers) {
    half = Math.max(half, f.box.cx - f.box.minX, f.box.maxX + 1 - f.box.cx);
    top = Math.max(top, f.box.bottom + f.lift - f.box.minY);
  }
  // (tight: one flower shown big, right up to the lines it stands between)
  const pad = Math.round((tight ? 3 : 10) * DETAIL);
  const below = tight ? 0 : 8 * DETAIL;
  return { w: Math.ceil(2 * (half + pad)), h: Math.ceil(top + 2 * pad + below), ground: Math.ceil(top + pad) };
}

// Paint a flower as it looks now into `canvas` (`em` big), its middle in the
// middle, standing on the ground line, its grown stem under it as in the garden.
function stand(canvas, f, em) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const x = Math.round(em.w / 2 - f.box.cx);
  if (f.stem) ctx.drawImage(f.stem.canvas, x, em.ground - f.stem.h);
  ctx.drawImage(f.canvas, x, em.ground - (f.box.bottom + f.lift));
}

// How long, in words: "12 min", "2 h 14 min", "3 d 4 h".
function howLong(ms) {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 1) return 'less than a minute';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

// The same, short, for under a flower in the grid: "14 min", "2 h", "3 d".
function shortly(ms) {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`;
}

// How often, and by how many: two rows of a flower's table.
const redrawRows = (times, people) => [
  ['redrawn', times ? `${times}×` : 'never'],
  ['by', people ? `${people} ${people === 1 ? 'person' : 'people'}` : times ? '–' : 'its gardener'],
];

// A flower's number as a glyph table writes a code: "007".
const code = (no) => String(no).padStart(3, '0');

// A flower in the garden now, as the album shows it.
function liveItem(f, no) {
  return {
    key: f.id,
    no,
    flower: f,
    live: true,
    paint: (now) => f.update(now),
    age: (now) => shortly(now - f.bornAt),
    facts(now) {
      const bloom = f.bloomGoneAt(now);
      const left = f.dugAt != null ? 'being dug up' : bloom >= 1 ? 'only its stem' : `${Math.max(1, Math.round((1 - bloom) * 100))}%`;
      return [['planted', momentLabel(f.bornAt)], ['alive', howLong(now - f.bornAt)], ...redrawRows(f.redraws, f.by.length), ['left', left]];
    },
    // the drawing it was planted as: kept once it's redrawn, or still the one it has
    first: () => f.first ?? (f.redraws ? null : { pixels: f.pixels, colors: f.colors }),
    planted: f.bornAt,
  };
}

// A flower of one of the weeks before (js/weeks.js), as it was at its freshest.
function pastItem(d) {
  return {
    key: d.flower.id,
    no: d.no,
    flower: d.flower,
    live: false,
    paint: () => d.flower.paintGone(0, 0),
    age: () => shortly(d.lived),
    facts: () => [['planted', stepName(d.planted)], ['lived', howLong(d.lived)], ...redrawRows(d.redraws, d.people)],
    first: () => d.first,
    planted: d.bornAt,
  };
}

// The step of a made-up week when its garden was fullest.
const fullest = (week) => {
  let best = STEPS - 1;
  let most = -1;
  for (let s = 0; s < STEPS; s++) {
    const n = week.flowers.filter((d) => d.steps[s]).length;
    if (n >= most) [best, most] = [s, n];
  }
  return best;
};

const LAYOUTS = ['spread', 'card', 'specimen'];
const TICK_MS = 500; // how often the open album catches up with the garden
const ARM_MS = 4000; // how long the shovel waits for its second press
const PLAY_MS = 170; // a step of a week's timelapse, played through as it opens

// The exported PNG: one art px is EXPORT_PX image px (a whole number, about 3
// per BASE px, so every grain comes out the same size), and the strip is as
// wide as the old album's paper relative to the drawings.
const EXPORT_PX = Math.max(1, Math.round(3 / DETAIL));
const EXPORT_W = Math.round((ART * EXPORT_PX) / 0.55);

const make = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

export class Album {
  constructor({ onOpen, onClose, garden, onDig }) {
    this.onOpen = onOpen;
    this.onClose = onClose;
    this.onDig = onDig;
    this.garden = garden;
    this.el = document.getElementById('album');
    this.book = this.el.querySelector('.book');
    this.openBtn = document.getElementById('album-open');
    this.closeBtn = document.getElementById('album-close');
    this.digBtn = document.getElementById('album-dig');
    this.spine = this.el.querySelector('.spine');
    this.tabs = { week: document.getElementById('album-week'), past: document.getElementById('album-past') };
    const page = (el) => ({ el, frame: el.querySelector('.page-frame'), title: el.querySelector('.page-title'), body: el.querySelector('.page-body'), key: '' });
    this.pages = { a: page(this.el.querySelector('.page-a')), b: page(this.el.querySelector('.page-b')) };
    // measures one of the album's art px (its --px) in css px, for the sprayed lines
    this.probe = make('div', 'album-probe');
    this.el.append(this.probe);
    // (on a smaller screen the pages go one under the other, style.css)
    this.phone = matchMedia('(max-width: 1000px)');
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.#build();

    this.view = 'week'; // or 'weeks' (the folders), or 'past' (one of them open)
    this.week = null; // the week open, in 'past'
    this.items = [];
    this.cells = new Map(); // by item key
    this.hover = null; // the key of the flower being pointed at
    this.pinned = null; // the key of the one pressed
    this.armed = null; // the shovel's been pressed once, for this flower
    this.timer = null;

    this.room = null; // the shared album of picked flowers, once the room is there (useRoom)
    this.entries = [];
    this.#setEntries(store.loadAlbum());

    this.#applyLayout();
    onSettings(() => this.#applyLayout());
    this.phone.addEventListener('change', () => this.#applyLayout());
    new ResizeObserver(() => this.#drawPaper()).observe(this.book);
    for (const p of Object.values(this.pages)) new ResizeObserver(() => this.#frame(p)).observe(p.el);

    this.openBtn.addEventListener('click', () => this.open());
    this.closeBtn.addEventListener('click', () => this.close());
    this.digBtn.addEventListener('click', () => this.#dig());
    this.tabs.week.addEventListener('click', () => this.#show('week'));
    this.tabs.past.addEventListener('click', () => this.#show('weeks'));
    // (the weeks before take a moment to make up: begun as the tab's reached for)
    for (const type of ['pointerenter', 'focus']) this.tabs.past.addEventListener(type, () => this.#pastWeeks().forEach((w) => w.build?.()));
    this.pages.b.body.addEventListener('scroll', () => this.#placeCard(), { passive: true });
    window.addEventListener('keydown', (e) => {
      if (this.isOpen && e.key === 'Escape' && !e.target.closest?.('#dev')) this.close();
    });
  }

  // The parts the pages are made of; #place puts them on the pages.
  #build() {
    // the week: when, its prompt, and for a week before, its garden's timelapse
    this.lead = make('div', 'lead');
    this.when = make('p', 'lead-when');
    this.prompt = make('p', 'lead-prompt prompt');
    this.lapse = make('figure', 'lapse');
    this.lapseCanvas = make('canvas');
    this.lapseCanvas.setAttribute('role', 'img');
    this.slider = Object.assign(make('input'), { type: 'range', min: 0, max: STEPS - 1, step: 1, value: STEPS - 1 });
    this.slider.setAttribute('aria-label', 'when in the week');
    this.stepOut = make('output', 'lapse-when');
    const steps = make('label', 'lapse-steps');
    steps.append(this.slider, this.stepOut);
    this.lapse.append(this.lapseCanvas, steps);
    this.slider.addEventListener('input', () => {
      this.#stopPlaying();
      this.#drawLapse();
    });
    this.back = make('button', 'word back', '‹ the weeks before');
    this.back.type = 'button';
    this.back.addEventListener('click', () => this.#show('weeks'));
    this.lead.append(this.back, this.when, this.prompt);

    // the flowers, like the glyphs of a font
    this.flowersEl = make('div', 'flowers');
    this.count = make('p', 'count');
    this.glyphs = make('ol', 'glyphs');
    this.none = make('p', 'none');
    this.flowersEl.append(this.count, this.glyphs, this.none);

    // the weeks before, in folders
    this.folders = make('ol', 'folders');

    // the flowers people picked that week, back when they could
    this.picked = make('section', 'picked');
    this.pickedHead = make('h3', 'picked-head');
    this.pickedList = make('ol', 'polaroids');
    this.picked.append(this.pickedHead, this.pickedList);

    // one flower, big, and its story
    this.detail = make('div', 'detail');
    this.detail.setAttribute('aria-live', 'polite');
  }

  get isOpen() {
    return !this.el.hidden;
  }

  get layout() {
    return LAYOUTS.includes(settings.albumLayout) ? settings.albumLayout : 'spread';
  }

  open() {
    this.view = 'week';
    this.pinned = this.hover = null;
    this.el.hidden = false;
    this.#show('week');
    this.#drawPaper();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.#tick(), TICK_MS);
    this.onOpen();
    this.closeBtn.focus({ preventScroll: true });
  }

  close() {
    this.el.hidden = true;
    clearInterval(this.timer);
    this.timer = null;
    this.#stopPlaying();
    this.#disarm();
    this.onClose();
  }

  // ---------- layout ----------

  #applyLayout() {
    this.el.dataset.layout = this.layout;
    if (!this.isOpen) return;
    this.#show(this.view, { keep: true });
    this.#drawPaper();
  }

  // Put the parts on the pages for the layout and what's being looked at.
  #place() {
    const { a, b } = this.pages;
    const content = this.view === 'weeks' ? this.folders : this.flowersEl;
    // (a week before's timelapse stands over its flowers, so the flower's
    // page only ever holds the flower)
    if (this.layout === 'spread') {
      a.body.replaceChildren(this.lead, this.detail);
      b.body.replaceChildren(this.lapse, content, this.picked);
    } else {
      a.body.replaceChildren(this.detail);
      b.body.replaceChildren(this.lead, this.lapse, content, this.picked);
    }
    this.#titles();
  }

  // What each page is headed: the word "album" on the first, and on the
  // other what it shows (in the spread), or the flower on its card.
  #titles() {
    const { a, b } = this.pages;
    const spread = this.layout === 'spread';
    const item = this.#shown();
    const what = this.view === 'week' ? 'this week' : this.view === 'weeks' ? 'the weeks before' : weekLabel(this.week);
    a.title.textContent = spread ? 'album' : item ? `no. ${item.no}` : 'a flower';
    b.title.textContent = spread ? what : 'album';
    this.when.textContent = what;
    // a card only comes up with a flower; the strip is there unless it's the
    // folders, with no flowers to show
    a.el.hidden = spread ? false : this.layout === 'card' ? !item : this.view === 'weeks';
    this.#frame(a);
    this.#frame(b);
  }

  // The sprayed paper of the pages, the tabs and the spine, for their sizes now.
  #drawPaper() {
    if (!this.isOpen) return;
    for (const p of Object.values(this.pages)) this.#frame(p);
    const px = this.#px();
    if (!px) return;
    const side = getComputedStyle(this.book.querySelector('.tabs')).flexDirection === 'row' ? 'up' : 'right';
    for (const tab of Object.values(this.tabs)) {
      const paper = tab.querySelector('.tab-paper');
      const key = [tab.offsetWidth, tab.offsetHeight, px, side].join('|');
      if (paper.dataset.key === key || !tab.offsetWidth) continue;
      paper.dataset.key = key;
      drawTab(paper, tab.offsetWidth, tab.offsetHeight, px, side, tab === this.tabs.week ? 1642 : 1671);
    }
    const s = this.spine;
    const key = [s.offsetWidth, s.offsetHeight, px].join('|');
    if (s.offsetWidth && s.dataset.key !== key) {
      s.dataset.key = key;
      drawSpine(s, s.offsetWidth, s.offsetHeight, px);
    }
  }

  #px() {
    return this.probe.offsetWidth / 1000;
  }

  // Spray a page's paper and line for its size now, the line leaving a gap
  // for its title (layout sizes, not on-screen ones: the book is still
  // rising into place as the album opens).
  #frame(page) {
    if (!this.isOpen || page.el.hidden) return;
    const px = this.#px();
    const width = page.el.offsetWidth;
    // what's on the page keeps clear of its line, wherever the line wanders
    if (width) page.el.style.setProperty('--side', `${Math.round(frameInset(width, px || 1.4) + 12)}px`);
    const height = page.el.offsetHeight;
    const words = document.createRange();
    words.selectNodeContents(page.title);
    const r = words.getBoundingClientRect();
    const s = page.el.getBoundingClientRect();
    const k = s.width / width || 1;
    const title = { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
    if (!px || !width || !height || !r.width) return;
    const key = [width, height, px, title.x, title.y, title.w, title.h].join('|');
    if (key === page.key) return;
    page.key = key;
    drawFrame(page.frame, width, height, title, px);
  }

  // ---------- what's being looked at ----------

  // `view`: 'week' (this week's flowers), 'weeks' (the folders) or 'past'
  // (`week`, one of them). `keep`: the same again, laid out anew.
  async #show(view, { week = this.week, keep = false } = {}) {
    if (!keep || view !== this.view) {
      this.pinned = this.hover = null;
      this.#disarm();
    }
    this.view = view;
    this.week = view === 'past' ? week : null;
    this.#stopPlaying();
    const past = view !== 'week';
    this.tabs.week.setAttribute('aria-pressed', String(!past));
    this.tabs.past.setAttribute('aria-pressed', String(past));
    this.el.dataset.view = view;
    this.back.hidden = view !== 'past';
    this.lapse.hidden = !(view === 'past' && week?.build);
    this.digBtn.hidden = view !== 'week';

    if (view === 'week') {
      this.#promptLine('this week, draw', currentTheme().prompt);
      this.#setItems(this.#liveItems());
    } else if (view === 'weeks') {
      this.#promptLine(null, 'open a week to watch its garden grow, morning and evening, monday to sunday');
    } else {
      this.#promptLine('that week, draw', week.theme?.prompt ?? week.prompt ?? '');
      this.#setItems(week.flowers ? week.flowers.map(pastItem) : [], { waiting: !!week.build && !week.flowers });
    }
    this.#renderPicked();
    this.#place();
    if (view === 'weeks') this.#renderFolders();
    this.#showDetail();
    this.#syncDig();
    if (!keep) {
      const scroller = this.phone.matches ? this.el : this.pages.b.body;
      scroller.scrollTop = this.pages.a.body.scrollTop = 0;
    }
    // a week before: made up the first time it's opened, then played through
    if (view !== 'past' || !week.build) return;
    if (!week.flowers) {
      await week.build();
      if (this.view !== 'past' || this.week !== week) return;
      this.#setItems(week.flowers.map(pastItem));
      this.#titles();
    }
    if (keep) this.#drawLapse();
    else this.#play();
  }

  #promptLine(label, text) {
    this.prompt.replaceChildren();
    if (label) this.prompt.append(make('span', 'prompt-label', label), ' ');
    this.prompt.append(make('span', label ? 'prompt-text' : 'lead-hint', text));
  }

  // The garden's flowers now, numbered in the order they were planted.
  #liveItems() {
    return this.garden.flowers
      .slice()
      .sort((a, b) => a.bornAt - b.bornAt || (a.id < b.id ? -1 : 1))
      .map((f, i) => liveItem(f, i + 1));
  }

  // What the grid's made of: changes when a flower comes or goes, or is redrawn.
  #gridKey(items) {
    return items.map((it) => `${it.key}:${it.flower.rev}`).join(',');
  }

  // Lay out the grid for `items`, every flower in the same em box.
  // (`waiting`: a week's flowers are still being made up.)
  #setItems(items, { waiting = false } = {}) {
    this.items = items;
    this.gridKey = this.#gridKey(items);
    this.em = emOf(items.map((it) => it.flower));
    const { w, h, ground } = this.em;
    this.glyphs.style.setProperty('--ratio', `${w} / ${h}`);
    this.glyphs.style.setProperty('--ground', `${(ground / h) * 100}%`);
    this.cells.clear();
    const now = Date.now();
    this.glyphs.replaceChildren(
      ...items.map((item) => {
        const li = make('li');
        const button = make('button', 'cell');
        button.type = 'button';
        const art = make('span', 'cell-art');
        const canvas = make('canvas');
        canvas.width = w;
        canvas.height = h;
        art.append(canvas);
        const foot = make('span', 'cell-foot');
        const age = make('span', 'cell-age');
        foot.append(make('span', 'cell-no', code(item.no)), age);
        button.append(art, foot);
        li.append(button);
        const cell = { li, button, canvas, age, item };
        this.cells.set(item.key, cell);
        this.#paintCell(cell, now);
        // pointing at a flower shows it, where that doesn't move the flowers about
        // (with the pages one under the other it would: there, only pressing does)
        const peek = () => !this.phone.matches;
        button.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && peek() && this.#point(item.key));
        button.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.#point(null));
        button.addEventListener('focus', () => button.matches(':focus-visible') && peek() && this.#point(item.key));
        button.addEventListener('blur', () => this.#point(null));
        button.addEventListener('click', () => this.#pin(this.pinned === item.key ? null : item.key));
        return li;
      }),
    );
    const n = items.length;
    const live = this.view === 'week';
    this.count.textContent = n ? `${n} ${n === 1 ? 'flower' : 'flowers'} ${live ? 'in the garden' : 'that week'}` : '';
    this.none.hidden = !!n;
    this.none.replaceChildren(
      ...(waiting
        ? ['digging it out…']
        : live
          ? ['nothing growing right now', make('small', '', 'draw a flower, and it shows up here')]
          : ['its garden wasn’t kept', make('small', '', 'only the flowers picked from it')]),
    );
    if (this.pinned && !this.cells.has(this.pinned)) this.pinned = null;
    if (this.hover && !this.cells.has(this.hover)) this.hover = null;
    this.#markPinned();
  }

  #paintCell(cell, now) {
    const { item, canvas, age, button } = cell;
    item.paint(now);
    stand(canvas, item.flower, this.em);
    const ago = item.age(now);
    if (age.textContent !== ago) {
      age.textContent = ago;
      button.setAttribute('aria-label', `flower no. ${item.no}, ${item.live ? 'alive' : 'lived'} ${ago}`);
    }
  }

  // Every half second while it's open: this week's flowers wither on, come
  // and go, and the one shown says how long it's been alive.
  #tick() {
    if (this.view !== 'week') return;
    const now = Date.now();
    const items = this.#liveItems();
    if (this.#gridKey(items) !== this.gridKey) {
      this.#setItems(items);
      this.#titles();
      this.#showDetail();
      this.#syncDig();
      return;
    }
    for (const cell of this.cells.values()) this.#paintCell(cell, now);
    this.#showDetail({ again: true });
  }

  // ---------- one flower ----------

  #point(key) {
    if (key === this.hover) return;
    this.hover = key;
    this.#showDetail();
  }

  #pin(key) {
    this.pinned = key;
    this.#disarm();
    this.#markPinned();
    this.#showDetail();
    this.#syncDig();
    // on a phone, the flower's page is scrolled to
    if (key && this.phone.matches && this.layout !== 'card') this.pages.a.el.scrollIntoView({ behavior: this.still ? 'auto' : 'smooth', block: 'start' });
  }

  #markPinned() {
    for (const [key, { button }] of this.cells) button.setAttribute('aria-pressed', String(key === this.pinned));
  }

  #shown() {
    const key = this.hover ?? this.pinned;
    return key ? this.cells.get(key)?.item ?? null : null;
  }

  // Show the flower pointed at (or else the one pressed) big, with its story.
  // `again`: only its words and its withering have moved on.
  #showDetail({ again = false } = {}) {
    const item = this.#shown();
    const now = Date.now();
    if (again && item && this.detailKey === `${item.key}:${item.flower.rev}`) {
      this.#paintBig(item);
      this.#fillFacts(item.facts(now));
      return;
    }
    this.detailKey = item ? `${item.key}:${item.flower.rev}` : null;
    if (!item) {
      const hint = this.view === 'weeks' ? '' : 'point at a flower, or press one, to see how long it’s been alive and who’s redrawn it';
      this.detail.replaceChildren(...(hint ? [make('div', 'specimen empty'), make('p', 'hint', hint)] : []));
    } else {
      const no = make('h3', 'detail-no');
      no.append(make('span', '', `no. ${item.no}`), make('span', 'detail-code', code(item.no)));
      // the flower big, over the lines it stands between, like a glyph
      const em = emOf([item.flower], { tight: true });
      this.bigEm = em;
      const big = make('div', 'specimen');
      big.style.setProperty('--ratio', `${em.w} / ${em.h}`);
      this.bigCanvas = make('canvas');
      this.bigCanvas.width = em.w;
      this.bigCanvas.height = em.h;
      const top = em.ground - (item.flower.box.bottom + item.flower.lift - item.flower.box.minY);
      const guide = (cls, y, word) => {
        const g = make('span', `guide ${cls}`);
        g.style.top = `${(y / em.h) * 100}%`;
        g.append(make('i', '', word));
        return g;
      };
      big.append(this.bigCanvas, guide('top', top, 'top'), guide('ground', em.ground, 'ground'));
      this.#paintBig(item);
      // the drawing it was planted as, like a photo taken that day
      const first = item.first();
      const photo = make('figure', 'polaroid');
      const shot = make('div', 'shot');
      if (first) shot.append(drawingCanvas(first.pixels, first.colors));
      photo.append(shot, make('figcaption', '', first ? `as planted, ${momentLabel(item.planted)}` : 'its first drawing wasn’t kept'));
      this.factsEl = make('dl', 'facts');
      this.#fillFacts(item.facts(now));
      const row = make('div', 'detail-row');
      row.append(big, photo);
      this.detail.replaceChildren(no, row, this.factsEl);
    }
    if (this.layout !== 'spread') this.#titles();
    this.#placeCard();
  }

  // The flower's table: what, and how much, a row each.
  #fillFacts(rows) {
    this.factsEl.replaceChildren(
      ...rows.map(([k, v]) => {
        const row = make('div', 'fact');
        row.append(make('dt', '', k), make('dd', '', v));
        return row;
      }),
    );
  }

  #paintBig(item) {
    item.paint(Date.now());
    stand(this.bigCanvas, item.flower, this.bigEm);
  }

  // In the card layout the flower's card floats by its cell (beside it, where
  // there's room, and kept on the book).
  #placeCard() {
    const a = this.pages.a.el;
    const floating = this.layout === 'card' && !this.phone.matches;
    const cell = floating ? this.cells.get(this.hover ?? this.pinned)?.button : null;
    if (!cell) return;
    const book = this.book.getBoundingClientRect();
    const c = cell.getBoundingClientRect();
    const w = a.offsetWidth;
    const h = a.offsetHeight;
    let x = c.right - book.left - 18;
    if (x + w > book.width + 60) x = c.left - book.left - w + 18;
    const y = Math.min(Math.max(c.top - book.top - 40, -10), book.height - h + 10);
    a.style.left = `${Math.round(x)}px`;
    a.style.top = `${Math.round(y)}px`;
  }

  // ---------- the shovel ----------

  #syncDig() {
    const item = this.pinned ? this.cells.get(this.pinned)?.item : null;
    this.digBtn.disabled = !item?.live || item.flower.dugAt != null;
    this.digBtn.setAttribute('aria-label', item?.live ? `dig up flower no. ${item.no}` : 'dig up a flower: press one in the album first');
  }

  // Press once, it asks; again within a few seconds, the flower's dug up.
  #dig() {
    const item = this.pinned ? this.cells.get(this.pinned)?.item : null;
    if (!item?.live || item.flower.dugAt != null) return;
    if (this.armed !== item.key) {
      this.#disarm();
      this.armed = item.key;
      this.digBtn.dataset.note = 'dig it up?';
      this.armTimer = setTimeout(() => this.#disarm(), ARM_MS);
      return;
    }
    this.#disarm();
    this.onDig(item.flower);
    this.#syncDig();
    this.#showDetail();
  }

  #disarm() {
    clearTimeout(this.armTimer);
    this.armed = null;
    delete this.digBtn.dataset.note;
  }

  // ---------- the weeks before ----------

  // The weeks there are folders for, newest first: the made-up ones (unless
  // dev mode's put them away), and any other week something was picked in.
  #pastWeeks() {
    const here = weekOf().index;
    const byIndex = new Map();
    if (settings.demoWeeks !== false) for (const w of pastWeeks()) byIndex.set(w.index, w);
    for (const { week, prompt } of weeksOf(this.entries)) {
      if (week.index < here && !byIndex.has(week.index)) byIndex.set(week.index, { index: week.index, monday: week.monday, prompt, theme: null });
    }
    return [...byIndex.values()].sort((a, b) => b.index - a.index);
  }

  #renderFolders() {
    const weeks = this.#pastWeeks();
    if (!weeks.length) {
      this.folders.replaceChildren(make('li', 'none', 'no weeks before this one yet'));
      return;
    }
    const px = this.#px();
    this.folders.replaceChildren(
      ...weeks.map((week) => {
        const li = make('li');
        const button = make('button', 'folder');
        button.type = 'button';
        const paper = make('span', 'folder-paper');
        paper.setAttribute('aria-hidden', 'true');
        const thumb = make('canvas', 'folder-garden');
        thumb.setAttribute('aria-hidden', 'true');
        const prompt = week.theme?.prompt ?? week.prompt ?? '';
        button.append(paper, thumb, make('span', 'folder-when', weekLabel(week)), make('span', 'folder-prompt', prompt));
        button.setAttribute('aria-label', `${weekLabel(week)}${prompt ? `: ${prompt}` : ''}`);
        button.addEventListener('click', () => this.#show('past', { week }));
        li.append(button);
        requestAnimationFrame(() => {
          if (button.offsetWidth) drawFolder(paper, button.offsetWidth, button.offsetHeight, px || 1.4, 1700 + week.index);
          // its garden when it was fullest
          if (!week.build) return;
          week.build().then(() => {
            if (!thumb.isConnected) return;
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            thumb.width = Math.round(thumb.offsetWidth * dpr);
            thumb.height = Math.round(thumb.offsetHeight * dpr);
            drawStep(week, fullest(week), thumb);
          });
        });
        return li;
      }),
    );
  }

  // Play a week's garden through from monday morning, once, as it opens.
  #play() {
    this.#stopPlaying();
    if (this.still) {
      this.slider.value = STEPS - 1;
      this.#drawLapse();
      return;
    }
    let s = 0;
    this.slider.value = 0;
    this.#drawLapse();
    this.playing = setInterval(() => {
      if (++s >= STEPS) return this.#stopPlaying();
      this.slider.value = s;
      this.#drawLapse();
    }, PLAY_MS);
  }

  #stopPlaying() {
    clearInterval(this.playing);
    this.playing = null;
  }

  #drawLapse() {
    const week = this.week;
    if (!week?.flowers) return;
    const s = Number(this.slider.value);
    const c = this.lapseCanvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round((c.offsetWidth || 480) * dpr);
    const h = Math.round((c.offsetHeight || 300) * dpr);
    if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h });
    drawStep(week, s, c);
    this.stepOut.textContent = stepName(s);
    const there = week.flowers.filter((d) => d.steps[s]).length;
    c.setAttribute('aria-label', `the garden on ${stepName(s)}: ${there} ${there === 1 ? 'flower' : 'flowers'}`);
  }

  // ---------- picked flowers ----------

  // Share the picked flowers: from now on they're the room's (`room` is a
  // keyed channel, js/shared.js). Ones picked in this browser that the room
  // hasn't had yet go in first.
  useRoom(room) {
    this.room = room;
    const own = store.loadAlbum();
    const fresh = own.filter((e) => !e.shared).map(entryOf).filter(Boolean);
    if (fresh.length) {
      room.putMany(fresh);
      store.saveAlbum(own.map((e) => ({ ...e, shared: true })));
    }
    room.onChange((records) => this.#setEntries(Object.values(records)));
    this.#setEntries(Object.values(room.get()));
  }

  // The picked flowers are now `list` (in any order, duplicates and unreadable ones left out).
  #setEntries(list) {
    const byId = new Map();
    for (const r of list) {
      const e = entryOf(r);
      if (e) byId.set(e.id, e);
    }
    this.entries = [...byId.values()].sort((a, b) => a.keptAt - b.keptAt || (a.id < b.id ? -1 : 1));
    this.entries.forEach((e, i) => (e.no = i + 1));
    if (this.isOpen && this.view !== 'weeks') this.#renderPicked();
  }

  // The flowers picked in the week being looked at, as polaroids.
  #renderPicked() {
    const index = this.view === 'week' ? weekOf().index : this.week?.index;
    const entries = this.view === 'weeks' ? [] : this.entries.filter((e) => weekOf(e.drawnAt).index === index).reverse();
    this.picked.hidden = !entries.length;
    this.pickedHead.textContent = this.view === 'week' ? 'picked this week' : 'picked that week';
    this.pickedList.replaceChildren(
      ...entries.map((e) => {
        const li = make('li', 'polaroid');
        const shot = make('div', 'shot');
        const canvas = make('canvas');
        const img = imageOf(e);
        canvas.width = img.width;
        canvas.height = img.height;
        canvas.getContext('2d').putImageData(img, 0, 0);
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `picked flower no. ${e.no}`);
        shot.append(canvas);
        li.append(shot, make('p', 'caption', `no. ${e.no} · ${dateLabel(e.keptAt)}`));
        return li;
      }),
    );
  }

  // Empty the picked flowers: everyone's in the shared garden, and this browser's copy.
  clear() {
    if (this.room) this.room.clear();
    store.saveAlbum([]);
    this.#setEntries([]);
  }

  // The picked flowers as one tall PNG, week by week, newest first, each
  // under its prompt, on the paper strip, one art px drawn as EXPORT_PX image
  // px. Resolves to a Blob.
  async exportPng() {
    const k = EXPORT_W / 460; // image px per css px of the old on-screen strip
    const hand = getComputedStyle(document.documentElement).getPropertyValue('--hand').trim() || 'sans-serif';
    const titleFont = `700 ${30 * k}px ${hand}`;
    const labelFont = `700 ${20 * k}px ${hand}`;
    const promptFont = `300 ${26 * k}px ${hand}`;
    await Promise.all([document.fonts.load(titleFont, 'album'), document.fonts.load(labelFont, 'no. 0'), document.fonts.load(promptFont, 'a flower')]);
    const strip = new Image();
    strip.src = 'img/strip.png';
    await strip.decode();

    const measure = document.createElement('canvas').getContext('2d');
    const itemOf = (entry) => {
      const label = `no. ${entry.no} · ${dateLabel(entry.keptAt)}`;
      measure.font = labelFont;
      const [x0, y0, x1, y1] = entry.box;
      const w = (x1 - x0 + 1) * EXPORT_PX;
      const h = (y1 - y0 + 1) * EXPORT_PX;
      return { entry, label, w, h, lw: measure.measureText(label).width };
    };
    // the weeks that have flowers, each with its heading
    const weeks = weeksOf(this.entries)
      .filter((wk) => wk.entries.length)
      .map((wk) => ({ ...wk, items: wk.entries.map(itemOf) }));

    const titleH = 30 * k * 1.4;
    const labelH = 20 * k * 1.4 + 10 * k; // the caption plus its gap and margin
    const headH = 20 * k * 1.4 + 26 * k * 1.4 + 30 * k; // a week's two lines and the room under them
    const gap = 44 * k;
    const weekGap = 70 * k;
    let height = 72 * k + titleH + 28 * k;
    for (const wk of weeks) {
      height += headH + wk.items.reduce((sum, it) => sum + it.h + labelH, 0) + gap * Math.max(0, wk.items.length - 1);
    }
    height += weekGap * Math.max(0, weeks.length - 1);
    height = Math.ceil(height + 120 * k);

    const c = document.createElement('canvas');
    c.width = EXPORT_W;
    c.height = height;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = settings.background;
    ctx.fillRect(0, 0, c.width, c.height);
    const tileH = Math.round((EXPORT_W * strip.naturalHeight) / strip.naturalWidth);
    for (let y = 0; y < height; y += tileH) ctx.drawImage(strip, 0, y, EXPORT_W, tileH);

    // the words get the same sprayed edge as on screen, where the browser can
    const text = (str, font, color, x, y) => {
      ctx.save();
      ctx.filter = 'url(#spray)';
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(str, x, y);
      ctx.restore();
    };

    const mid = EXPORT_W / 2;
    let y = 72 * k;
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#2a2530';
    text('album', titleFont, ink, mid, y);
    y += titleH + 28 * k;
    weeks.forEach((wk, n) => {
      if (n) y += weekGap - gap;
      text(wk.label, labelFont, '#6f6a76', mid, y);
      y += 20 * k * 1.4;
      if (wk.prompt) text(wk.prompt, promptFont, ink, mid, y);
      y += 26 * k * 1.4 + 30 * k;
      wk.items.forEach((it, i) => {
        // odd ones lean left, even ones right, as they used to on screen
        const cx = mid + (i % 2 ? 1 : -1) * 0.08 * Math.max(it.w, it.lw);
        const art = document.createElement('canvas');
        art.width = it.w / EXPORT_PX;
        art.height = it.h / EXPORT_PX;
        art.getContext('2d').putImageData(imageOf(it.entry), 0, 0);
        ctx.drawImage(art, Math.round(cx - it.w / 2), Math.round(y), it.w, it.h);
        y += it.h + 10 * k;
        text(it.label, labelFont, '#6f6a76', cx, y);
        y += 20 * k * 1.4 + gap;
      });
    });

    return new Promise((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('could not make the png'))), 'image/png'),
    );
  }

  // Export the picked flowers and hand them to the browser as a download.
  async downloadPng() {
    const blob = await this.exportPng();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `grain-garden-album-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
