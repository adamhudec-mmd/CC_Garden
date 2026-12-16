// Sprays the icons drawn the way a six-year-old would (wobbly, lopsided, the
// line carrying on past where it started), with the garden's own spray
// (js/brush.js) and hand (tools/make-assets.mjs), and saves them in img/ as
// black masks (style.css fills them with the ink colour), at 1× and 2×:
//
//   icon-shovel-big.png   100 px   planting in the studio, digging up in the album
//   icon-week.png          52 px   the album's tab for this week
//   icon-folder.png        52 px   the album's tab for the weeks before
//
//   node tools/make-icons.mjs                 the album's tabs
//   node tools/make-icons.mjs shovel          only the ones named
//
// Each line is about as thick as the icons it sits next to (the book and the
// X: ~5.7 css px at 80–100 px, ~3.5 at 52 px).

import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as brush from '../js/brush.js';
import { mulberry32 } from '../js/noise.js';
import { DEFAULTS } from '../js/settings.js';
import { hand, handLoop } from './make-assets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRINGE = { amount: DEFAULTS.sprayAmount, range: DEFAULTS.sprayRanges[1] ?? 0.5, spread: DEFAULTS.brushSpread, density: DEFAULTS.brushDensity, speck: 1 };

// A black mask PNG of an ink buffer (1 = ink).
function save(file, buf, size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (buf[y * size + x]) raw.set([0, 0, 0, 255], y * (size * 4 + 1) + 1 + x * 4);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  fs.writeFileSync(path.join(ROOT, file), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
  console.log(`${file}  ${size}×${size}`);
}

// Spray an icon `size` px square. `draw(pen)` draws it in a 0..100 box (or
// 0..200 for the shovel, `box`), with pen.line(points) and pen.loop(…); r is
// the spray's radius in px of the PNG.
function spray(size, r, seed, draw, box = 100) {
  const k = size / box;
  const buf = new Uint8Array(size * size);
  const rand = mulberry32(seed);
  let n = 0;
  const at = ([x, y]) => [x * k, y * k];
  // the hand presses harder and lighter as it goes, and lifts at the ends
  const stroke = (pts, press = 0.25) => {
    const phase = rand() * 6.28;
    const m = pts.length - 1;
    for (let i = 1; i <= m; i++) {
      const t = i / m;
      const p = (1 + press * Math.sin(phase + t * 7.3) * Math.sin(phase * 0.7 + t * 3.1)) * (0.8 + 0.2 * Math.min(1, t * 10, (1 - t) * 10));
      brush.sprayLine(buf, size, ...pts[i - 1], ...pts[i], r * p, 1, rand, FRINGE);
    }
  };
  draw({
    line: (pts, { bow = 2.5, tremble = 0.7 } = {}) => stroke(hand(pts.map(at), mulberry32(seed + ++n), { bow: bow * k, tremble: tremble * k })),
    loop: (cx, cy, rx, ry, rot, { lump = 0.2, over = 0.9, tremble = 0.7 } = {}) =>
      stroke(handLoop(cx * k, cy * k, rx * k, ry * k, rot, mulberry32(seed + ++n), { lump, over, tremble: tremble * k, bends: 3 })),
  });
  return buf;
}

// ---------- the shovel ----------

// Along its shaft (a: from the blade's tip up to the grip) and across it (c),
// in a 200 px box, the shaft at about 45°: a lopsided blade gone round in one
// go and on past where it started, a stick that wanders and pokes into the
// blade, a lumpy grip a bit too big.
function shovel({ line, loop }) {
  const xy = ([a, c]) => [(a + c) / Math.SQRT2, (c - a) / Math.SQRT2];
  const C = 140;
  line([[4, 112], [-12, 101], [-34, 96], [-56, 102], [-74, 114], [-86, 128], [-90, 139], [-84, 150], [-70, 161], [-50, 170], [-28, 174], [-12, 173], [-6, 166], [-2, 150], [2, 132], [6, 116], [7, 101]].map(xy), { bow: 5, tremble: 1.4 });
  line([[-18, C + 5], [8, C + 3], [26, C - 3], [44, C - 1], [60, C + 4]].map(xy), { bow: 4, tremble: 1.3 });
  const [gx, gy] = xy([84, C + 4]);
  loop(gx, gy, 26, 26 * 0.74, 1.1, { lump: 0.26, over: 1.1, tremble: 1.4 });
}

// ---------- the album's tabs ----------

// A flower: a ring of loopy petals round a middle that doesn't quite close,
// a stem that wanders down, and one leaf.
function week({ line, loop }) {
  const [cx, cy] = [50, 33];
  loop(cx, cy, 8, 7.5, 0.3, { lump: 0.2, over: 0.7 });
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * Math.PI * 2 + (i % 2 ? 0.12 : -0.08);
    const d = 17 + (i % 3) * 1.5;
    loop(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 9 + (i % 2), 6, a, { lump: 0.25, over: 0.5 });
  }
  line([[cx + 1, cy + 22], [cx - 2, cy + 40], [cx + 1, cy + 62]], { bow: 3 });
  line([[cx, cy + 46], [cx + 10, cy + 36], [cx + 20, cy + 35], [cx + 14, cy + 45], [cx + 1, cy + 49]], { bow: 1.5 });
}

// A folder: its tab up at the back, the body gone round lopsided, the front's
// edge across it.
function folder({ line }) {
  line([[10, 36], [12, 24], [38, 22], [44, 32], [88, 30], [90, 52], [88, 82], [48, 85], [12, 83], [10, 58], [11, 34], [24, 33]], { bow: 3, tremble: 0.9 });
  line([[13, 44], [52, 41], [89, 43]], { bow: 2.5 });
}

const ICONS = {
  // (the spray's radius for each size gives a line as thick as its neighbours')
  shovel: { file: 'icon-shovel-big', size: 100, r: 3.2, seed: 37, draw: shovel, box: 200 },
  week: { file: 'icon-week', size: 52, r: 1.45, seed: 5, draw: week },
  folder: { file: 'icon-folder', size: 52, r: 1.6, seed: 9, draw: folder },
};

if (import.meta.main) {
  const named = process.argv.slice(2);
  const which = named.length ? named : ['week', 'folder'];
  for (const name of which) {
    const icon = ICONS[name];
    if (!icon) throw new Error(`no icon called ${name}: ${Object.keys(ICONS).join(', ')}`);
    for (const scale of [1, 2]) {
      const size = icon.size * scale;
      save(`img/${icon.file}${scale === 2 ? '@2x' : ''}.png`, spray(size, icon.r * scale, icon.seed + scale, icon.draw, icon.box), size);
    }
  }
}
