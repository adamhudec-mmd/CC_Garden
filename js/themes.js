// The flower of the week: a prompt for what to draw, a new one every Monday,
// the same for everyone (it goes by the date, so nobody has to choose it).
// Every flower planted remembers the week's prompt it was drawn for, and the
// album keeps the flowers picked from the garden week by week under theirs: an
// archive of every week's garden (js/album.js).
// Dev mode can pick another to try (settings.theme), and fill the garden with
// flowers that fit it, to see how a day of them might look (js/main.js keeps
// those to this browser).
//
// The examples are drawn the way people draw theirs: each starts from one of
// the predefined stems a new sheet starts with (js/stems.js), in the stem
// colour, and the flower is sprayed onto its tip with the same brush grain
// (settings.sprayFringe), kept to the paper's sprayed edge like a drawing on
// the sheet (noise.js). Laid out in BASE px like the seed flowers (js/seed.js).
// Every example is put together from parts picked at random (a head, petals,
// a middle, leaves, colours, and the theme's own ideas, each with several ways
// to be), and a garden filled with them never has the same picks twice: each
// flower is one of a kind, as people's would be.

import { ART, BASE, DETAIL } from './config.js';
import { sprayPath, sprayStamp } from './brush.js';
import { loop, wobble } from './seed.js';
import { drawStem } from './stems.js';
import { settings, sprayFringe } from './settings.js';
import { mulberry32, sprayedEdge } from './noise.js';

const TAU = Math.PI * 2;

// the garden's neon colours (config.js), and the ink
const C = {
  red: '#ff1744', pink: '#ff1fb4', orange: '#ff6a00', yellow: '#ffd000', green: '#00e65c',
  sky: '#00b4ff', blue: '#2d5bff', violet: '#7c3aff', ink: '#161418', leaf: '#00a843',
};
const BRIGHT = [C.red, C.pink, C.orange, C.yellow, C.sky, C.blue, C.violet];

// ---------- spraying, in BASE px ----------

const fine = (pts) => pts.map(([x, y]) => [x * DETAIL, y * DETAIL]);
const jit = (rand, a) => (rand() - 0.5) * 2 * a;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// A kit for drawing one flower: the buffer, its randomness, the colours it
// uses (pixel value v is colours[v - 1]) and a record of every pick made, so
// two flowers with the same picks can be told apart from the rest.
function kit(buf, rand) {
  const colors = [];
  const sig = [];
  const fringe = sprayFringe(0.5); // the grain people's strokes have
  const k = {
    buf,
    rand,
    colors,
    sig,
    // pick one of a list, remembering which
    ch(list) {
      const i = Math.floor(rand() * list.length);
      sig.push(i);
      return list[i];
    },
    // a whole number from..to, remembered too
    num(from, to) {
      return k.ch(Array.from({ length: to - from + 1 }, (_, i) => from + i));
    },
    // the pixel value of a colour, added to the flower's colours if new
    v(hex) {
      let i = colors.indexOf(hex);
      if (i < 0) i = colors.push(hex) - 1;
      return i + 1;
    },
    // a bright colour other than these
    other(...not) {
      return k.ch(BRIGHT.filter((c) => !not.includes(c)));
    },
    path(pts, r, hex) {
      sprayPath(buf, ART, fine(pts), r * DETAIL, k.v(hex), rand, fringe);
    },
    ring(cx, cy, rx, ry, rot, r, hex, wob = 1) {
      k.path(loop(cx, cy, rx, ry, rot, rand, wob), r, hex);
    },
    dot(x, y, r, hex) {
      sprayStamp(buf, ART, x * DETAIL, y * DETAIL, r * DETAIL, k.v(hex), rand, fringe);
    },
    // a filled blob: rings closing in on the middle
    blob(cx, cy, rx, ry, rot, hex) {
      for (let f = 1; f > 0.08; f -= 0.14) k.ring(cx, cy, rx * f, ry * f, rot, 2.8, hex, 0.5 * f);
    },
    // The sheet's own start: one of the predefined stems, in the stem colour,
    // as a new drawing gets. Its tip { x, y }, its foot, and the points along it.
    stem() {
      const { tip, pts } = drawStem(buf, k.v(k.stemColor), rand, fringe);
      return { x: tip[0], y: tip[1], foot: pts[0], pts };
    },
    // more stem, drawn on by hand from the tip, as people do to reach a head
    // they've drawn further off
    neck(pts, r = 2.8) {
      k.path(line(pts, rand, 0.7, 12), r, k.stemColor);
    },
    stemColor: settings.stemColor,
  };
  return k;
}

// A wobbly line through the points given.
function line(pts, rand, wob = 0.8, n = 24) {
  const wb = wobble(rand, wob);
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    for (let j = 0; j < n; j++) {
      const t = j / n;
      out.push([ax + (bx - ax) * t + wb(i + t), ay + (by - ay) * t + wb(i + t + 5)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// A heart outline, `s` across, pointing down (or turned by `rot`).
function heart(cx, cy, s, rot = 0) {
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * TAU;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    const q = s / 34;
    pts.push([cx + (x * Math.cos(rot) - y * Math.sin(rot)) * q, cy + (x * Math.sin(rot) + y * Math.cos(rot)) * q]);
  }
  return pts;
}

// ---------- parts every theme can use ----------

// Where a head `s` across goes: sitting on the stem's tip, with `room` px
// kept free above it (for a hat, say). Near the paper's top it comes down over
// the stem; near a side it moves in, joined to the tip by a little more stem.
function onTip(k, t, s, room = 0) {
  const cx = clamp(t.x + jit(k.rand, 3), s + 6, BASE - s - 6);
  const cy = clamp(t.y - s * 0.85, s + 8 + room, BASE - s - 10);
  if (Math.abs(cx - t.x) > 4) k.neck([[t.x, t.y], [cx, cy + s * 0.6]]);
  return [cx, cy];
}

// A leaf drawn on along the stem, at `at` (0 foot … 1 tip), out to `side`.
function leafOn(k, t, at, side, size, kind = 'oval') {
  const [lx, ly] = t.pts[Math.round(clamp(at, 0, 1) * (t.pts.length - 1))];
  const a = side > 0 ? -0.5 : Math.PI + 0.5;
  const cx = lx + Math.cos(a) * size, cy = ly + Math.sin(a) * size;
  if (kind === 'round') k.ring(cx, cy, size * 0.6, size * 0.6, 0, 2.4, k.stemColor, 0.4);
  else if (kind === 'heart') k.path(heart(cx, cy, size * 1.3, a + Math.PI / 2), 2.4, k.stemColor);
  else k.ring(cx, cy, size, size * 0.42, a, 2.4, k.stemColor, 0.6);
}

// A flower's head round (cx, cy), about `s` across from the middle to the
// petals' tips, in one of many ways. `petal` and `middle` are its colours.
function head(k, cx, cy, s, { petal = k.ch(BRIGHT), middle = k.other(petal), kinds, middles } = {}) {
  const { rand } = k;
  const kind = k.ch(kinds || ['oval', 'round', 'pointy', 'star', 'daisy', 'double', 'spiral', 'tulip', 'bell']);
  const n = k.num(4, 9);
  const rot = rand() * TAU;
  const r = 2.6 + rand() * 0.8;
  if (kind === 'oval') {
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      k.ring(cx + Math.cos(a) * s * 0.55, cy + Math.sin(a) * s * 0.55, s * 0.45, s * (0.18 + rand() * 0.12), a, r, petal, 0.8);
    }
  } else if (kind === 'round') {
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      k.ring(cx + Math.cos(a) * s * 0.6, cy + Math.sin(a) * s * 0.6, s * 0.34, s * 0.34, 0, r, petal, 0.4);
    }
  } else if (kind === 'pointy') {
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      const w = 0.32;
      k.path([[cx + Math.cos(a - w) * s * 0.3, cy + Math.sin(a - w) * s * 0.3], [cx + Math.cos(a) * s, cy + Math.sin(a) * s], [cx + Math.cos(a + w) * s * 0.3, cy + Math.sin(a + w) * s * 0.3]], r, petal);
    }
  } else if (kind === 'star') {
    const pts = [];
    for (let i = 0; i <= n * 2; i++) {
      const a = rot + (i / (n * 2)) * TAU;
      const rr = i % 2 ? s * 0.45 : s;
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    k.path(pts, r, petal);
  } else if (kind === 'daisy') {
    const many = n * 2 + 4;
    for (let i = 0; i < many; i++) {
      const a = rot + (i / many) * TAU;
      k.path([[cx + Math.cos(a) * s * 0.35, cy + Math.sin(a) * s * 0.35], [cx + Math.cos(a) * s, cy + Math.sin(a) * s]], r * 0.75, petal);
    }
  } else if (kind === 'double') {
    const inner = k.other(petal, middle);
    for (const [q, col, off] of [[1, petal, 0], [0.62, inner, Math.PI / n]]) {
      for (let i = 0; i < n; i++) {
        const a = rot + off + (i / n) * TAU;
        k.ring(cx + Math.cos(a) * s * 0.55 * q, cy + Math.sin(a) * s * 0.55 * q, s * 0.42 * q, s * 0.22 * q, a, r * (0.6 + 0.4 * q), col, 0.6);
      }
    }
  } else if (kind === 'spiral') {
    const pts = [];
    for (let i = 0; i <= 80; i++) {
      const t = i / 80;
      const a = rot + t * TAU * 3;
      pts.push([cx + Math.cos(a) * s * t, cy + Math.sin(a) * s * t]);
    }
    k.path(pts, r, petal);
  } else if (kind === 'tulip') {
    const w = s * 0.8;
    k.path([[cx - w, cy - w * 0.8], [cx - w * 0.9, cy + w * 0.4], [cx - w * 0.4, cy + w], [cx + w * 0.4, cy + w], [cx + w * 0.9, cy + w * 0.4], [cx + w, cy - w * 0.8], [cx + w * 0.45, cy - w * 0.25], [cx, cy - w], [cx - w * 0.45, cy - w * 0.25], [cx - w, cy - w * 0.8]], r, petal);
    return; // a tulip has no middle showing
  } else {
    // a bell, hanging a little to one side, with a frilly hem
    const w = s * 0.75;
    const pts = [[cx - w * 0.3, cy - w], [cx + w * 0.3, cy - w], [cx + w * 0.75, cy + w * 0.5]];
    for (let i = 0; i <= 6; i++) pts.push([cx + w * 0.75 - (i / 6) * w * 1.5, cy + w * 0.5 + (i % 2 ? 4 : 0)]);
    pts.push([cx - w * 0.3, cy - w]);
    k.path(pts, r, petal);
    return;
  }
  const mid = k.ch(middles || ['ring', 'dot', 'spiral', 'seeds', 'ring', 'dot']);
  if (mid === 'ring') k.ring(cx, cy, s * 0.24, s * 0.24, 0, r, middle, 0.4);
  else if (mid === 'dot') k.dot(cx, cy, s * 0.18, middle);
  else if (mid === 'spiral') {
    const pts = [];
    for (let i = 0; i <= 30; i++) pts.push([cx + Math.cos(i * 0.6) * i * 0.25, cy + Math.sin(i * 0.6) * i * 0.25]);
    k.path(pts, 1.4, middle);
  } else for (let i = 0; i < 7; i++) k.dot(cx + jit(rand, s * 0.2), cy + jit(rand, s * 0.2), 1.3, middle);
}

// Eyes, in one of a few ways.
function eyes(k, cx, cy, gap, big, hex, kinds) {
  const kind = k.ch(kinds || ['wide', 'dots', 'happy', 'spiral', 'one big']);
  const look = [jit(k.rand, 1), jit(k.rand, 1)];
  if (kind === 'one big') {
    k.ring(cx, cy, big * 1.3, big * 1.3, 0, 1.4, hex, 0.3);
    k.dot(cx + look[0] * big * 0.5, cy + look[1] * big * 0.5, big * 0.6, hex);
    return;
  }
  for (const side of [-1, 1]) {
    const x = cx + side * gap;
    if (kind === 'wide') {
      k.ring(x, cy, big, big, 0, 1.4, hex, 0.3);
      k.dot(x + look[0] * big * 0.35, cy + look[1] * big * 0.35, big * 0.45, hex);
    } else if (kind === 'dots') k.dot(x, cy, big * 0.5, hex);
    else if (kind === 'happy') k.path([[x - big * 0.7, cy + 1], [x, cy - big * 0.6], [x + big * 0.7, cy + 1]], 1.2, hex);
    else {
      const pts = [];
      for (let i = 0; i <= 20; i++) pts.push([x + Math.cos(i * 0.7) * i * big * 0.05, cy + Math.sin(i * 0.7) * i * big * 0.05]);
      k.path(pts, 1, hex);
    }
  }
}

// A mouth, in one of a few ways (or none).
function mouth(k, cx, cy, w, hex, kinds) {
  const kind = k.ch(kinds || ['smile', 'o', 'zigzag', 'none', 'grin']);
  if (kind === 'smile') k.path([[cx - w, cy], [cx, cy + w * 0.6], [cx + w, cy]], 1.3, hex);
  else if (kind === 'o') k.ring(cx, cy + 1, w * 0.4, w * 0.5, 0, 1.2, hex, 0.2);
  else if (kind === 'zigzag') k.path([[cx - w, cy], [cx - w / 2, cy + 2], [cx, cy], [cx + w / 2, cy + 2], [cx + w, cy]], 1.2, hex);
  else if (kind === 'grin') k.path([[cx - w, cy], [cx + w, cy], [cx + w * 0.6, cy + w * 0.6], [cx - w * 0.6, cy + w * 0.6], [cx - w, cy]], 1.2, hex);
}

// A sparkle: a little cross or star.
function sparkle(k, x, y, s, hex) {
  const kind = k.ch(['plus', 'star', 'dot']);
  if (kind === 'plus') {
    k.path([[x - s, y], [x + s, y]], 1.3, hex);
    k.path([[x, y - s], [x, y + s]], 1.3, hex);
  } else if (kind === 'star') {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * TAU;
      pts.push([x + Math.cos(a) * (i % 2 ? s * 0.4 : s), y + Math.sin(a) * (i % 2 ? s * 0.4 : s)]);
    }
    k.path(pts, 1.1, hex);
  } else k.dot(x, y, s * 0.4, hex);
}

// ---------- the themes ----------

// Each: id, the prompt (what to draw, said playfully), and draw(k), which
// sprays one example with the kit k, starting from the sheet's stem (k.stem()).
export const THEMES = [
  {
    id: 'coffee',
    prompt: 'a flower that had way too much coffee',
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      const s = 23 + rand() * 9;
      const [cx, cy] = onTip(k, t, s);
      const petal = k.ch([C.orange, C.yellow, C.red, C.pink, C.violet]);
      head(k, cx, cy, s, { petal, kinds: ['star', 'pointy', 'daisy', 'spiral', 'double'], middle: k.other(petal) });
      eyes(k, cx, cy - 2, 5 + rand() * 3, 3.5 + rand() * 2, C.ink, ['wide', 'spiral', 'one big']);
      mouth(k, cx, cy + 7, 5, C.ink, ['zigzag', 'o', 'grin']);
      // buzzing about it: jitters, steam, lightning, or a little cup by the stem
      const extra = k.ch(['jitters', 'steam', 'cup', 'bolts']);
      if (extra === 'jitters' || extra === 'bolts') {
        for (let i = 0; i < k.num(4, 8); i++) {
          const a = rand() * TAU, d = s + 7 + rand() * 6;
          const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
          if (extra === 'jitters') k.path([[x - 3, y], [x, y - 2], [x + 3, y]], 1.5, C.ink);
          else k.path([[x, y - 5], [x - 2, y], [x + 2, y], [x, y + 5]], 1.4, C.yellow);
        }
      } else if (extra === 'steam') {
        for (const dx of [-8, 0, 8]) k.path(line([[cx + dx, cy - s - 4], [cx + dx + 4, cy - s - 12], [cx + dx - 2, cy - s - 20]], rand, 1.2, 8), 1.6, C.sky);
      } else {
        const x = clamp(t.foot[0] + (t.x > t.foot[0] ? -1 : 1) * 28, 16, BASE - 22), y = 106;
        k.path([[x - 9, y - 10], [x - 7, y + 8], [x + 7, y + 8], [x + 9, y - 10], [x - 9, y - 10]], 2.2, C.orange);
        k.ring(x + 12, y - 1, 4, 5, 0, 1.6, C.orange, 0.2);
        for (const dx of [-3, 3]) k.path(line([[x + dx, y - 13], [x + dx + 2, y - 20]], rand, 0.8, 6), 1.2, C.sky);
      }
    },
  },
  {
    id: 'moon',
    prompt: 'a flower that grew on the moon',
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      const R = 22 + rand() * 12;
      // more stem from the tip, curling up as if it weighed nothing
      const cx = clamp(t.x + jit(rand, 10), R + 8, BASE - R - 8);
      const cy = Math.max(R + 8, t.y - R - 10 - rand() * 14);
      const curls = k.ch([1, 1.5, 2]);
      const neck = [];
      for (let i = 0; i <= 30; i++) {
        const u = i / 30;
        neck.push([t.x + (cx - t.x) * u + Math.sin(u * TAU * curls) * 6 * (1 - u), t.y + (cy + R * 0.9 - t.y) * u]);
      }
      k.path(neck, 2.8, k.stemColor);
      const glow = k.ch([C.yellow, C.violet, C.sky, C.orange, C.pink]);
      const kind = k.ch(['crescent', 'full', 'half', 'ringed']);
      const side = k.ch([-1, 1]);
      if (kind === 'crescent' || kind === 'half') {
        const arc = (rx, off) => {
          const out = [];
          for (let i = 0; i <= 30; i++) {
            const a = -Math.PI / 2 + (i / 30) * Math.PI;
            out.push([cx + off + side * Math.cos(a) * rx, cy + Math.sin(a) * R]);
          }
          return out;
        };
        const inner = kind === 'half' ? arc(0.01, 0) : arc(R * 0.45, side * -R * 0.15);
        k.path([...arc(R, 0), ...inner.reverse()], 3, glow);
      } else {
        k.ring(cx, cy, R, R, 0, 3, glow, 0.6);
        if (kind === 'ringed') k.ring(cx, cy, R * 1.55, R * 0.4, jit(rand, 0.4), 2.2, k.other(glow), 0.4);
      }
      // craters, and maybe a face
      for (let i = 0; i < k.num(1, 4); i++) k.ring(cx + side * R * 0.25 + side * jit(rand, R * 0.4), cy + jit(rand, R * 0.5), 1.5 + rand() * 2.5, 1.5 + rand() * 2.5, 0, 1.2, glow, 0.2);
      if (k.ch([false, true])) eyes(k, cx + side * R * 0.35, cy - 3, 3.5, 2.5, C.ink, ['happy', 'dots']);
      // stars about it
      const star = k.other(glow);
      for (let i = 0; i < k.num(1, 5); i++) {
        const a = rand() * TAU, d = R + 10 + rand() * 16;
        sparkle(k, clamp(cx + Math.cos(a) * d, 10, BASE - 10), clamp(cy + Math.sin(a) * d, 10, BASE - 30), 3 + rand() * 3, star);
      }
    },
  },
  {
    id: 'hat',
    prompt: 'a flower wearing a tiny hat',
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      const s = 18 + rand() * 7;
      const w = 9 + rand() * 4, h = 12 + rand() * 6;
      const [cx, cy] = onTip(k, t, s, h * 1.6);
      head(k, cx, cy, s, { kinds: ['oval', 'round', 'pointy', 'daisy', 'double', 'star'] });
      // the hat, tipped a little, on top of the head
      const tilt = jit(rand, 0.35);
      const hx = cx + jit(rand, 3), hy = cy - s * 0.95;
      const put = (pts) => pts.map(([x, y]) => [hx + x * Math.cos(tilt) - y * Math.sin(tilt), hy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
      const hat = k.ch(['top hat', 'party', 'beanie', 'crown', 'cowboy', 'beret', 'propeller']);
      const col = k.ch([C.ink, C.red, C.violet, C.blue, C.orange, C.pink]);
      const band = k.other(col);
      if (hat === 'top hat') {
        k.path(put([[-w * 1.8, 0], [w * 1.8, 0]]), 2.6, col);
        k.path(put([[-w, 0], [-w * 0.9, -h], [w * 0.9, -h], [w, 0]]), 2.6, col);
        k.path(put([[-w * 0.95, -3], [w * 0.95, -3]]), 1.8, band);
      } else if (hat === 'party') {
        k.path(put([[-w, 0], [0, -h * 1.5], [w, 0], [-w, 0]]), 2.4, col);
        k.dot(...put([[0, -h * 1.5 - 3]])[0], 3, band);
        k.path(put([[-w * 0.5, -h * 0.5], [w * 0.4, -h * 0.75]]), 1.6, band);
      } else if (hat === 'beanie') {
        const dome = [];
        for (let i = 0; i <= 16; i++) dome.push([Math.cos(Math.PI + (i / 16) * Math.PI) * w, Math.sin(Math.PI + (i / 16) * Math.PI) * h]);
        k.path(put(dome), 2.6, col);
        k.path(put([[-w - 1, 0], [w + 1, 0]]), 3.2, band);
        k.ring(...put([[0, -h - 4]])[0], 3.5, 3.5, 0, 2, band, 0.5);
      } else if (hat === 'crown') {
        k.path(put([[-w, 0], [-w, -h], [-w / 2, -h * 0.5], [0, -h * 1.2], [w / 2, -h * 0.5], [w, -h], [w, 0], [-w, 0]]), 2.2, C.yellow);
        k.dot(...put([[0, -h * 0.3]])[0], 2, band);
      } else if (hat === 'cowboy') {
        k.path(put([[-w * 2.1, -4], [-w * 1.6, 0], [w * 1.6, 0], [w * 2.1, -4]]), 2.6, col);
        k.path(put([[-w * 0.9, 0], [-w * 0.8, -h], [0, -h * 0.75], [w * 0.8, -h], [w * 0.9, 0]]), 2.6, col);
      } else if (hat === 'beret') {
        k.ring(...put([[0, -h * 0.35]])[0], w * 1.4, h * 0.45, tilt, 2.6, col, 0.5);
        k.path(put([[0, -h * 0.8], [1, -h * 1.1]]), 1.8, col);
      } else {
        const dome = [];
        for (let i = 0; i <= 16; i++) dome.push([Math.cos(Math.PI + (i / 16) * Math.PI) * w, Math.sin(Math.PI + (i / 16) * Math.PI) * h * 0.8]);
        k.path(put(dome), 2.4, col);
        k.path(put([[0, -h * 0.8], [0, -h * 1.2]]), 1.5, C.ink);
        k.path(put([[-w, -h * 1.3], [w, -h * 1.1]]), 1.8, band);
      }
    },
  },
  {
    id: 'sleepy',
    prompt: 'a very, very sleepy flower',
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      // it nods off the way its stem leans
      const side = t.x === t.foot[0] ? k.ch([-1, 1]) : Math.sign(t.x - t.foot[0]);
      const s = 15 + rand() * 5;
      const pose = k.ch(['droop', 'nod', 'flop']);
      let hx, hy;
      if (pose === 'droop') {
        // more stem, bowed over from the tip, the head hanging off its end
        hx = clamp(t.x + side * s * 1.4, s + 6, BASE - s - 6);
        hy = t.y + s * 0.5;
        k.neck([[t.x, t.y], [t.x + side * s * 0.6, t.y - s * 0.7], [hx, hy - s * 0.8]]);
      } else if (pose === 'nod') {
        hx = clamp(t.x + side * s * 0.6, s + 6, BASE - s - 6);
        hy = t.y - s * 0.5;
      } else {
        // flopped right over sideways
        hx = clamp(t.x + side * s * 1.2, s + 6, BASE - s - 6);
        hy = t.y - s * 0.1;
        k.neck([[t.x, t.y], [hx - side * s * 0.6, hy]]);
      }
      head(k, hx, hy, s, { kinds: ['oval', 'round', 'daisy', 'double'], middles: ['ring', 'dot'] });
      // eyes shut, maybe a nightcap
      for (const e of [-1, 1]) k.path([[hx + e * 4 - 2, hy], [hx + e * 4, hy + 1.5], [hx + e * 4 + 2, hy]], 1.2, C.ink);
      if (k.ch([false, true])) {
        const c = k.ch([C.blue, C.violet, C.sky, C.red]);
        k.path([[hx - s * 0.7, hy - s * 0.6], [hx + side * s * 1.3, hy - s * 1.5], [hx + s * 0.7, hy - s * 0.6], [hx - s * 0.7, hy - s * 0.6]], 2, c);
        k.ring(hx + side * s * 1.4, hy - s * 1.55, 3, 3, 0, 1.6, C.yellow, 0.3);
      }
      // zzz, getting bigger as they float up
      let zx = hx - side * (s + 4), zy = hy - s - 10;
      const zc = k.ch([C.ink, C.blue, C.violet]);
      for (let i = 0, z = 4 + rand() * 2; i < k.num(2, 4) && zy > 8; i++, z += 2) {
        k.path([[zx, zy], [zx + z, zy], [zx, zy + z], [zx + z, zy + z]], 1.4, zc);
        zx -= side * (z + 3);
        zy -= z + 3;
      }
      if (k.ch([false, true])) sparkle(k, clamp(72 - side * 40, 12, BASE - 12), 16 + rand() * 10, 4, C.yellow);
    },
  },
  {
    id: 'circles',
    prompt: 'a flower made only of circles',
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      const R = 16 + rand() * 7;
      const [cx, cy] = onTip(k, t, R * 1.45);
      // round leaves added on the stem
      for (let i = 0; i < k.num(0, 2); i++) leafOn(k, t, 0.3 + i * 0.25, i % 2 ? -1 : 1, 6 + rand() * 3, 'round');
      const a1 = k.ch(BRIGHT), a2 = k.other(a1), a3 = k.other(a1, a2);
      const kind = k.ch(['ring of circles', 'target', 'cluster', 'olympic']);
      if (kind === 'ring of circles') {
        const n = k.num(5, 10), rot = rand() * TAU, alternate = k.ch([false, true]);
        for (let i = 0; i < n; i++) {
          const a = rot + (i / n) * TAU;
          k.ring(cx + Math.cos(a) * R, cy + Math.sin(a) * R, R * 0.42, R * 0.42, 0, 2.4, alternate && i % 2 ? a3 : a1, 0.4);
        }
        k.ring(cx, cy, R * 0.5, R * 0.5, 0, 2.4, a2, 0.4);
      } else if (kind === 'target') {
        for (let f = 1, i = 0; f > 0.15; f -= 0.24, i++) k.ring(cx, cy, R * 1.3 * f, R * 1.3 * f, 0, 2.4, [a1, a2, a3][i % 3], 0.4);
      } else if (kind === 'cluster') {
        for (let i = 0; i < 9; i++) {
          const a = rand() * TAU, d = rand() * R;
          const rr = R * (0.25 + rand() * 0.35);
          k.ring(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rr, rr, 0, 2.2, [a1, a2, a3][i % 3], 0.3);
        }
      } else {
        for (let i = 0; i < 5; i++) {
          const x = cx + (i - 2) * R * 0.55, y = cy - R * 0.2 + (i % 2) * R * 0.45;
          k.ring(x, y, R * 0.45, R * 0.45, 0, 2.2, [a1, a2, a3, C.ink, C.green][i], 0.3);
        }
      }
      // bubbles floating up
      for (let i = 0; i < k.num(0, 5); i++) k.ring(clamp(cx + jit(rand, 36), 10, BASE - 10), 10 + rand() * Math.max(4, cy - R * 1.6 - 14), 1.5 + rand() * 3, 1.5 + rand() * 3, 0, 1.3, k.ch([a1, a2, a3]), 0.2);
    },
  },
  {
    id: 'shy',
    prompt: 'the shyest flower in the garden',
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      const side = k.ch([-1, 1]);
      const hide = k.ch(['leaf', 'two leaves', 'petals']);
      const s = 14 + rand() * 5;
      const blush = k.ch([C.pink, C.red, C.orange]);
      const [cx, cy] = onTip(k, t, s);
      head(k, cx, cy, s, { kinds: ['oval', 'round', 'pointy', 'daisy'], middles: ['dot', 'ring'] });
      k.dot(cx + side * 4, cy - 2, 1.8, C.ink);
      k.dot(cx + side * 9, cy + 2, 2.4, blush);
      if (hide === 'petals') {
        // covering its face with two big petal-hands
        for (const e of [-1, 1]) k.blob(cx + e * s * 0.45, cy + s * 0.2, s * 0.4, s * 0.75, e * 0.4, k.ch(BRIGHT));
      } else {
        // behind a huge leaf (or two) grown from its stem, sprayed solid so it hides the rest
        for (const e of hide === 'two leaves' ? [-1, 1] : [-side]) {
          const lx = cx + e * 11, ly = cy + 11, rot = e < 0 ? Math.PI + 1.0 : -1.0;
          k.blob(lx, ly, 22 + rand() * 5, 12 + rand() * 3, rot, k.stemColor);
          k.path([[lx - e * 15, ly + 13], [lx + e * 13, ly - 11]], 1.4, C.leaf);
        }
      }
    },
  },
  {
    id: 'sea',
    prompt: 'a flower from the bottom of the sea',
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      const kind = k.ch(['anemone', 'coral', 'jelly', 'kelp']);
      const a1 = k.ch([C.orange, C.pink, C.violet, C.red, C.yellow]), a2 = k.other(a1);
      const cx = t.x, by = t.y - 3;
      if (kind === 'anemone') {
        // a body on the tip, tentacles waving up out of it
        k.ring(cx, by, 13, 6, 0, 2.6, a1, 0.6);
        const n = k.num(6, 10);
        for (let i = 0; i < n; i++) {
          const a = -Math.PI + 0.35 + (i / (n - 1)) * (Math.PI - 0.7);
          const len = Math.min(16 + rand() * 18, by - 14), ph = rand() * TAU;
          const pts = [];
          for (let j = 0; j <= 20; j++) {
            const u = j / 20, d = len * u, sway = Math.sin(u * 6 + ph) * 4 * u;
            pts.push([cx + Math.cos(a) * (11 + d) - Math.sin(a) * sway, by - 3 + Math.sin(a) * (5 + d) + Math.cos(a) * sway]);
          }
          k.path(pts, 2.2, a2);
          k.dot(...pts[pts.length - 1], 2.2, a1);
        }
      } else if (kind === 'coral') {
        // branching on up from the tip
        const branch = (x, y, a, len, depth) => {
          const x2 = x + Math.cos(a) * len, y2 = Math.max(10, y + Math.sin(a) * len);
          k.path(line([[x, y], [x2, y2]], rand, 0.6, 8), 2.8 - depth * 0.4, a1);
          if (depth < 3) for (const d of [-0.45, 0.45]) branch(x2, y2, a + d + jit(rand, 0.15), len * 0.72, depth + 1);
          else k.dot(x2, y2, 2.2, a2);
        };
        branch(cx, t.y, -Math.PI / 2 + jit(rand, 0.15), 18 + rand() * 6, 0);
      } else if (kind === 'jelly') {
        // a jellyfish-flower floating up off the tip on a thread
        const w = 15 + rand() * 7, jy = Math.max(w + 8, t.y - 28 - rand() * 14);
        const jx = clamp(cx + jit(rand, 12), w + 6, BASE - w - 6);
        k.neck([[cx, t.y], [cx + 4, (t.y + jy) / 2 + 6], [jx, jy + 20]], 1.6);
        const dome = [];
        for (let i = 0; i <= 20; i++) dome.push([jx + Math.cos(Math.PI + (i / 20) * Math.PI) * w, jy + Math.sin(Math.PI + (i / 20) * Math.PI) * w * 0.8]);
        k.path([...dome, [jx - w, jy]], 2.8, a1);
        for (let i = 0; i < 5; i++) {
          const x = jx - w * 0.8 + (i / 4) * w * 1.6;
          k.path(line([[x, jy], [x + 3, jy + 10], [x - 2, jy + 20]], rand, 1, 8), 1.5, a2);
        }
        eyes(k, jx, jy - w * 0.3, 5, 2.4, C.ink, ['dots', 'happy']);
      } else {
        // seaweed: fronds waving up off the tip, a pearl among them
        const n = k.num(2, 4);
        for (let e = 0; e < n; e++) {
          const pts = [];
          const ph = rand() * TAU, lean = (e - (n - 1) / 2) * 9, top = 14 + rand() * 22;
          for (let j = 0; j <= 30; j++) {
            const u = j / 30;
            pts.push([cx + lean * u + Math.sin(u * 7 + ph) * 4 * u, t.y - u * (t.y - top)]);
          }
          k.path(pts, 2.4, e % 2 ? C.leaf : k.stemColor);
        }
        k.ring(cx + jit(rand, 4), t.y - 6, 3.4, 3.4, 0, 1.6, a2, 0.3);
      }
      // bubbles, and sometimes a fish
      for (let i = 0; i < k.num(1, 5); i++) k.ring(clamp(cx + jit(rand, 40), 10, BASE - 10), 10 + rand() * 26, 2 + rand() * 2.5, 2 + rand() * 2.5, 0, 1.3, C.sky, 0.2);
      if (k.ch([false, true])) {
        const fx = 20 + rand() * 104, fy = 16 + rand() * 26, d = k.ch([-1, 1]);
        const fc = k.other(a1, a2);
        k.ring(fx, fy, 7, 4, 0, 1.8, fc, 0.3);
        k.path([[fx - d * 7, fy], [fx - d * 12, fy - 4], [fx - d * 12, fy + 4], [fx - d * 7, fy]], 1.6, fc);
      }
    },
  },
  {
    id: 'creature',
    prompt: "a flower that's secretly a little creature",
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      const s = 18 + rand() * 6;
      const [cx, cy] = onTip(k, t, s);
      const at = (u) => t.pts[Math.round(u * (t.pts.length - 1))];
      const body = k.stemColor;
      // the stem is its body: arms out of it
      const [ax, ay] = at(0.62);
      const wave = k.ch([-1, 1]);
      for (const e of k.ch([[wave], [-1, 1]])) {
        const up = e === wave;
        k.neck([[ax, ay], [ax + e * 12, ay - (up ? 4 : -2)], [ax + e * 18, ay - (up ? 14 : -6)]], 2.2);
      }
      head(k, cx, cy, s, { kinds: ['oval', 'round', 'pointy', 'star', 'daisy', 'double'], middles: ['ring', 'ring'] });
      eyes(k, cx, cy - 3, 4.5, 3, C.ink);
      mouth(k, cx, cy + 4, 4, C.ink, ['smile', 'o', 'grin']);
      // and something else creaturely: antennae, horns, ears
      const extra = k.ch(['antennae', 'none', 'horns', 'ears']);
      if (extra === 'antennae') {
        for (const e of [-1, 1]) {
          k.path(line([[cx + e * 4, cy - s * 0.9], [cx + e * 11, cy - s * 1.6]], rand, 0.6, 8), 1.4, C.ink);
          k.dot(cx + e * 11, cy - s * 1.6, 2.2, C.ink);
        }
      } else if (extra === 'horns') {
        for (const e of [-1, 1]) k.path([[cx + e * 6, cy - s * 0.8], [cx + e * 9, cy - s * 1.4], [cx + e * 11, cy - s * 0.85]], 1.8, C.yellow);
      } else if (extra === 'ears') {
        for (const e of [-1, 1]) k.ring(cx + e * s * 0.75, cy - s * 0.75, s * 0.28, s * 0.32, 0, 1.8, C.ink, 0.3);
      }
    },
  },
  {
    id: 'love',
    prompt: "a flower that's head over heels in love",
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      const kind = k.ch(['heart petals', 'heart head', 'two in love', 'arrow']);
      const red = k.ch([C.red, C.pink]), other = k.ch([C.pink, C.red, C.violet, C.orange].filter((c) => c !== red));
      const s = 18 + rand() * 6;
      const [cx, cy] = onTip(k, t, s);
      if (kind === 'heart head') {
        k.path(heart(cx, cy, s * 1.9), 2.8, red);
        eyes(k, cx, cy - 3, 5, 3, C.ink, ['happy', 'dots']);
        mouth(k, cx, cy + 4, 3, C.ink, ['smile']);
      } else {
        const n = k.num(4, 7);
        const rot = rand() * TAU;
        for (let i = 0; i < n; i++) {
          const a = rot + (i / n) * TAU;
          k.path(heart(cx + Math.cos(a) * s * 0.65, cy + Math.sin(a) * s * 0.65, s * 0.75, a - Math.PI / 2), 2.4, i % 2 && n % 2 === 0 ? other : red);
        }
        k.ring(cx, cy, 5, 5, 0, 2.4, C.yellow, 0.4);
      }
      if (kind === 'arrow') {
        const a = jit(rand, 0.5) + Math.PI / 6;
        const x0 = cx - Math.cos(a) * 30, y0 = cy - Math.sin(a) * 30, x1 = cx + Math.cos(a) * 30, y1 = cy + Math.sin(a) * 30;
        k.path([[x0, y0], [x1, y1]], 1.5, C.ink);
        k.path([[x1 - Math.cos(a - 0.5) * 6, y1 - Math.sin(a - 0.5) * 6], [x1, y1], [x1 - Math.cos(a + 0.5) * 6, y1 - Math.sin(a + 0.5) * 6]], 1.5, C.ink);
      } else if (kind === 'two in love') {
        // a second one drawn in beside it, leaning in close
        const e = cx < 72 ? 1 : -1;
        const hx = clamp(cx + e * s * 1.8, s + 6, BASE - s - 6), hy = cy + 4 + jit(rand, 5);
        const [bx, by] = t.pts[Math.round(0.55 * (t.pts.length - 1))];
        k.neck([[bx, by], [hx + e * 4, (hy + by) / 2 + 6], [hx, hy + s * 0.6]]);
        head(k, hx, hy, s * 0.85, { petal: other, kinds: ['oval', 'round', 'pointy'] });
      }
      // little hearts floating off
      for (let i = 0; i < k.num(1, 5); i++) k.path(heart(clamp(cx + jit(rand, 44), 10, BASE - 10), 12 + rand() * Math.max(6, cy - s - 24), 6 + rand() * 4, jit(rand, 0.5)), 1.5, k.ch([red, other]));
    },
  },
  {
    id: 'rain',
    prompt: 'a flower ready for a rainy day',
    draw(k) {
      const { rand } = k;
      const t = k.stem();
      const kind = k.ch(['umbrella', 'cloud', 'drops', 'rainbow']);
      const col = k.ch([C.yellow, C.red, C.pink, C.orange, C.violet, C.sky]);
      let cx = t.x, cy = t.y, R = 0;
      if (kind === 'umbrella') {
        // its head is an umbrella, opened over the tip, the stem its handle
        R = 20 + rand() * 9;
        cx = clamp(t.x, R + 6, BASE - R - 6);
        cy = Math.max(R * 0.75 + 10, t.y - 2);
        const dome = [];
        for (let i = 0; i <= 30; i++) dome.push([cx + Math.cos(Math.PI + (i / 30) * Math.PI) * R, cy + Math.sin(Math.PI + (i / 30) * Math.PI) * R * 0.75]);
        const n = k.num(3, 6);
        const hem = [];
        for (let j = 0; j < n; j++) for (let i = 0; i <= 8; i++) hem.push([cx + R - ((j + i / 8) / n) * 2 * R, cy + Math.sin((i / 8) * Math.PI) * 4]);
        k.path([...dome, ...hem], 2.8, col);
        for (let j = 1; j < n; j++) k.path([[cx, cy - R * 0.75], [cx + R - (j / n) * 2 * R, cy + 2]], 1.5, col);
        k.dot(cx, cy - R * 0.75 - 2, 2, col);
      } else {
        const s = 16 + rand() * 5;
        [cx, cy] = onTip(k, t, s, kind === 'cloud' ? 26 : kind === 'rainbow' ? 14 : 0);
        R = s;
        if (kind === 'drops') {
          // petals that are raindrops
          const n = k.num(5, 8), rot = rand() * TAU;
          for (let i = 0; i < n; i++) {
            const a = rot + (i / n) * TAU;
            const x = cx + Math.cos(a) * s * 0.9, y = cy + Math.sin(a) * s * 0.9, p = s * 0.6;
            k.path([[x + Math.cos(a) * p, y + Math.sin(a) * p], [x + Math.cos(a + 1.8) * p * 0.45, y + Math.sin(a + 1.8) * p * 0.45], [x - Math.cos(a) * p * 0.5, y - Math.sin(a) * p * 0.5], [x + Math.cos(a - 1.8) * p * 0.45, y + Math.sin(a - 1.8) * p * 0.45], [x + Math.cos(a) * p, y + Math.sin(a) * p]], 2, k.ch([C.sky, C.blue]));
          }
          k.dot(cx, cy, 4, col);
        } else {
          head(k, cx, cy, s, { kinds: ['oval', 'round', 'pointy', 'daisy', 'double'] });
          if (kind === 'cloud') {
            // under a little rain cloud of its own
            const cyy = cy - s - 16;
            for (const [dx, dy, r] of [[-12, 2, 8], [0, -3, 10], [12, 2, 8], [-5, 5, 7], [7, 5, 7]]) k.ring(cx + dx, cyy + dy, r, r * 0.8, 0, 2.2, C.sky, 0.4);
            for (let i = 0; i < k.num(3, 6); i++) {
              const x = cx - 14 + i * 6 + jit(rand, 2), y = cyy + 12 + rand() * 4;
              k.path([[x, y], [x - 1.5, y + 4]], 1.3, C.blue);
            }
          } else {
            // a rainbow over it, after the rain
            for (const [i, c] of [C.red, C.yellow, C.sky].entries()) {
              const r = s * 1.7 - i * 4;
              const arc = [];
              for (let j = 0; j <= 24; j++) arc.push([cx + Math.cos(Math.PI + (j / 24) * Math.PI) * r, cy + 2 + Math.sin(Math.PI + (j / 24) * Math.PI) * r]);
              k.path(arc, 1.8, c);
            }
          }
        }
      }
      // raindrops all about
      for (let d = 0; d < k.num(3, 8); d++) {
        const x = 14 + rand() * 116, y = 10 + rand() * 30;
        if (Math.abs(x - cx) < R + 4 && y > cy - R - 30) continue;
        k.path([[x, y], [x - 2, y + 5], [x, y + 7], [x + 2, y + 5], [x, y]], 1.3, C.sky);
      }
    },
  },
];

const byId = new Map(THEMES.map((t) => [t.id, t]));

// Weeks start on Monday, in local time. Week 0 is the one the weekly prompt
// began with; the themes take turns from there, one a week.
const FIRST_WEEK = Date.UTC(2026, 11, 7); // Monday 7 December 2026
const WEEK_MS = 7 * 86400000;

// The week a moment falls in: its number, and the Monday it starts on.
export function weekOf(when = Date.now()) {
  const d = new Date(when);
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  const index = Math.round((Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate()) - FIRST_WEEK) / WEEK_MS);
  return { index, monday };
}

// The theme of the week a moment falls in.
export function themeOn(when = Date.now()) {
  const { index } = weekOf(when);
  return THEMES[((index % THEMES.length) + THEMES.length) % THEMES.length];
}

// A theme by its id (one a flower remembers), or null.
export const themeById = (id) => byId.get(id) || null;

// The theme in use here: this week's, unless another's been picked in dev mode.
export function currentTheme() {
  return byId.get(settings.theme) || themeOn();
}

// The theme `step` along from the current one (for dev mode's ‹ ›).
export function themeAfter(step) {
  const i = THEMES.indexOf(currentTheme());
  return THEMES[(i + step + THEMES.length) % THEMES.length];
}

// `n` example flowers for a theme, every one different: [{ pixels, colors }].
// One whose picks match an earlier one's is drawn again with other luck.
export function exampleFlowers(theme, n, seed = (Math.random() * 2 ** 32) >>> 0) {
  const out = [];
  const seen = new Set();
  for (let i = 0, tries = 0; out.length < n && tries < n * 20; i++, tries++) {
    const pixels = new Uint8Array(ART * ART);
    const k = kit(pixels, mulberry32(seed + i * 7919));
    theme.draw(k);
    // kept to the paper, as on the sheet
    const paper = sprayedEdge(ART, seed + i * 104729);
    for (let j = 0; j < pixels.length; j++) if (!paper[j]) pixels[j] = 0;
    // its head's kind and colours, and the theme's own picks, make it what it is
    const sig = `${k.sig.join('.')}|${k.colors.join('')}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ pixels, colors: k.colors });
  }
  return out;
}
