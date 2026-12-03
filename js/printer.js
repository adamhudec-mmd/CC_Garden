// The label printer: every flower drawn here for the first time comes out of
// the Brother QL as a label, and, if wanted, every flower anyone else plants
// in the shared garden from their own computer too. Redrawing a flower never
// prints it again.
//
// The garden hands the drawing to tools/print-bridge.py, running on the
// computer the printer is connected to, which prints it with
// brother-printer/label.py. It's off unless switched on in dev mode, and only
// in that one browser, so nobody else's browser goes looking for a printer.

import { ART, BASE, DETAIL, hexToRgb } from './config.js';
import { settings } from './settings.js';

export const BRIDGE = 'http://127.0.0.1:8010';

// Printer dots per BASE px. A 54 mm roll is 590 dots across, so the 144 px
// sheet already comes close to the roll's width, and label.py only has to
// stretch it a little to fit. Drawings are DETAIL art px per BASE px
// (js/config.js), so one art px is SCALE / DETAIL dots: the label is the same
// size at every DETAIL, only the grain gets finer.
const SCALE = 4;
// blank BASE px kept above and below the drawing
const MARGIN = 6;
// The palest a colour may print, 0 (black) … 255 (white). Neon yellow is
// nearly as light as the paper, so every colour is darkened a little to keep
// it from fading into the label.
const PALEST = 200;

// Under the flower, centred: when it was printed, written like the note on
// the swing (Playpen Sans, bold, sprayed with #spray from index.html). The
// words are sprayed, then blown up `scale` times with hard edges, as the
// flower is. Sprayed small and blown up more, the grain matched the flower's
// but clogged the letters at this size; this way they stay readable, about
// 3 mm tall on the label. `gap` and `below` are label dots: between the
// flower and the words, and under the words.
const WORDS = {
  font: '700 30px "Playpen Sans", "Comic Sans MS", sans-serif',
  scale: 1.25,
  gap: 4,
  below: 20,
};

// The grey a colour prints as: its lightness, as a black-and-white photo
// would show it (the same sum Pillow uses), darkened toward PALEST.
const toGrey = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return Math.round(((r * 299 + g * 587 + b * 114) / 1000) * (PALEST / 255));
};

// "26 nov 2026 · 15:04", the way the garden writes dates (album.js)
const stamp = (d) =>
  `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`.toLowerCase();

// The words, sprayed in black on a canvas of their own. Where a browser can't
// spray on a canvas, they're written plain.
async function sprayedWords(text) {
  await document.fonts.load(WORDS.font, text).catch(() => {});
  const pad = 8; // room for the spray to spread
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = WORDS.font;
  const m = probe.measureText(text);
  const c = document.createElement('canvas');
  c.width = Math.ceil(m.width + 2 * pad);
  c.height = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent + 2 * pad);
  const ctx = c.getContext('2d');
  ctx.font = WORDS.font;
  ctx.fillStyle = '#000';
  ctx.filter = 'url(#spray)';
  ctx.fillText(text, pad, pad + m.actualBoundingBoxAscent);
  return c;
}

// The label as a PNG (a data: URL): the drawing, cropped to its rows, with
// the date and time under it; or null if there's nothing on the drawing. The
// printer only prints black dots, so each colour becomes a grey of its own
// lightness, and the print bridge has label.py dither those greys into dots
// once it has fitted the picture to the roll. The whole width of the sheet is
// kept, so every flower prints at the same scale and a small flower stays small.
export async function flowerImage(pixels, colors, when = new Date()) {
  const greys = [255, ...colors.map(toGrey)]; // pixel v → greys[v]; 0 is paper
  let top = ART;
  let bottom = -1;
  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue;
    const y = (i / ART) | 0;
    if (y < top) top = y;
    bottom = y;
  }
  if (bottom < 0) return null;
  const margin = Math.round(MARGIN * DETAIL);
  top = Math.max(0, top - margin);
  bottom = Math.min(ART - 1, bottom + margin);
  const h = bottom - top + 1;

  const art = document.createElement('canvas');
  art.width = ART;
  art.height = h;
  const actx = art.getContext('2d');
  const img = actx.createImageData(ART, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < ART; x++) {
      const v = greys[pixels[(y + top) * ART + x]] ?? 0;
      const j = (y * ART + x) * 4;
      img.data[j] = img.data[j + 1] = img.data[j + 2] = v;
      img.data[j + 3] = 255;
    }
  }
  actx.putImageData(img, 0, 0);

  const words = await sprayedWords(stamp(when));
  const ww = words.width * WORDS.scale;
  const wh = words.height * WORDS.scale;

  const out = document.createElement('canvas');
  const artH = Math.round((h * SCALE) / DETAIL); // in dots
  out.width = BASE * SCALE;
  out.height = artH + WORDS.gap + wh + WORDS.below;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(art, 0, 0, out.width, artH);
  ctx.drawImage(words, Math.round((out.width - ww) / 2), artH + WORDS.gap, ww, wh);
  return out.toDataURL('image/png');
}

// Send a newly planted flower to the printer: one planted here, or one someone
// else planted (`theirs`). The garden doesn't wait for it: the bridge queues
// it, and reports how the print went in its own window.
export async function printFlower(flower, { theirs = false } = {}) {
  if (!settings.print || (theirs && !settings.printEveryone)) return;
  try {
    const image = await flowerImage(flower.pixels, flower.colors);
    if (!image) return;
    const r = await fetch(`${BRIDGE}/print`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: flower.id, image }),
    });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `bridge answered ${r.status}`);
  } catch (err) {
    console.warn(`[print] flower ${flower.id} wasn't sent to the printer`, err);
  }
}

// Is the bridge running? For the dev panel.
export async function bridgeReady() {
  try {
    return (await fetch(`${BRIDGE}/`, { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}
