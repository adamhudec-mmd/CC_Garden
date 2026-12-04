// The flower of the day: a prompt for what to draw, a different one each
// day, the same for everyone (it goes by the date, so nobody has to choose it).
// Dev mode can pick another to try (settings.theme), and fill the garden with
// flowers that fit it, to see how a day of them might look (js/main.js keeps
// those to this browser).
//
// Each theme draws its own example flowers with the spray brush people use,
// laid out in BASE px like the seed flowers (js/seed.js), with a stem coming
// up from the bottom of the paper so they stand in the ground like drawings do.
// Every example is put together from parts picked at random (a head, petals,
// a middle, a stem, leaves, colours, and the theme's own ideas, each with
// several ways to be), and a garden filled with them never has the same
// picks twice: each flower is one of a kind, as people's would be.

import { ART, BASE, DETAIL } from './config.js';
import { sprayPath, sprayStamp } from './brush.js';
import { loop, wobble } from './seed.js';
import { settings } from './settings.js';
import { mulberry32 } from './noise.js';

const TAU = Math.PI * 2;
const GROUND = BASE - 3;

// the garden's neon colours (config.js), and the ink
const C = {
  red: '#ff1744', pink: '#ff1fb4', orange: '#ff6a00', yellow: '#ffd000', green: '#00e65c',
  sky: '#00b4ff', blue: '#2d5bff', violet: '#7c3aff', ink: '#161418', leaf: '#00a843',
};
const BRIGHT = [C.red, C.pink, C.orange, C.yellow, C.sky, C.blue, C.violet];
const GREENS = [C.green, C.green, C.leaf];

// ---------- spraying, in BASE px ----------

const fine = (pts) => pts.map(([x, y]) => [x * DETAIL, y * DETAIL]);
const jit = (rand, a) => (rand() - 0.5) * 2 * a;

// A kit for drawing one flower: the buffer, its randomness, the colours it
// uses (pixel value v is colours[v - 1]) and a record of every pick made, so
// two flowers with the same picks can be told apart from the rest.
function kit(buf, rand) {
  const colors = [];
  const sig = [];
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
      sprayPath(buf, ART, fine(pts), r * DETAIL, k.v(hex), rand);
    },
    ring(cx, cy, rx, ry, rot, r, hex, wob = 1) {
      k.path(loop(cx, cy, rx, ry, rot, rand, wob), r, hex);
    },
    dot(x, y, r, hex) {
      sprayStamp(buf, ART, x * DETAIL, y * DETAIL, r * DETAIL, k.v(hex), rand);
    },
    // a filled blob: rings closing in on the middle
    blob(cx, cy, rx, ry, rot, hex) {
      for (let f = 1; f > 0.08; f -= 0.14) k.ring(cx, cy, rx * f, ry * f, rot, 2.8, hex, 0.5 * f);
    },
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

// A stem from the bottom of the paper up to (x, y): straight, curved, an S,
// leaning or zigzag, with none to three leaves of one kind. Its points.
function stem(k, x, y, { hex = k.ch(GREENS), r = 3 + k.rand() * 0.8, styles, leaves } = {}) {
  const { rand } = k;
  const style = k.ch(styles || ['straight', 'curve', 's', 'lean', 'zigzag']);
  const from = 72 + jit(rand, 10);
  const bend = (style === 'curve' ? 1 : style === 'lean' ? 0.5 : 0) * (8 + rand() * 10) * (rand() < 0.5 ? -1 : 1);
  const sCurve = style === 's' ? (5 + rand() * 6) * (rand() < 0.5 ? -1 : 1) : 0;
  const wb = wobble(rand, 1);
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const zig = style === 'zigzag' ? ((i % 10 < 5 ? i % 5 : 5 - (i % 5)) - 2.5) * 1.6 : 0;
    pts.push([from + (x - from) * t + Math.sin(t * Math.PI) * bend + Math.sin(t * TAU) * sCurve + wb(t * 4) + zig, GROUND + (y - GROUND) * t]);
  }
  k.path(pts, r, hex);
  const count = leaves ?? k.num(0, 3);
  const kind = k.ch(['oval', 'round', 'pointy', 'heart']);
  for (let n = 0; n < count; n++) {
    const at = 0.18 + (n / Math.max(1, count)) * 0.5 + rand() * 0.08;
    const [lx, ly] = pts[Math.round(at * 40)];
    const side = n % 2 ? -1 : 1;
    const a = side > 0 ? -0.5 : Math.PI + 0.5;
    const size = 7 + rand() * 5;
    const cx = lx + Math.cos(a) * size, cy = ly + Math.sin(a) * size;
    if (kind === 'oval') k.ring(cx, cy, size, size * 0.42, a, r * 0.85, hex, 0.6);
    else if (kind === 'round') k.ring(cx, cy, size * 0.6, size * 0.6, 0, r * 0.85, hex, 0.4);
    else if (kind === 'pointy') k.path([[lx, ly], [cx + Math.cos(a - 1.2) * size * 0.4, cy + Math.sin(a - 1.2) * size * 0.4], [lx + Math.cos(a) * size * 2, ly + Math.sin(a) * size * 2], [cx + Math.cos(a + 1.2) * size * 0.4, cy + Math.sin(a + 1.2) * size * 0.4], [lx, ly]], r * 0.8, hex);
    else k.path(heart(cx, cy, size * 1.3, a + Math.PI / 2), r * 0.8, hex);
  }
  return pts;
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
// sprays one example with the kit k.
export const THEMES = [
  {
    id: 'coffee',
    prompt: 'a flower that had way too much coffee',
    draw(k) {
      const { rand } = k;
      const cx = 72 + jit(rand, 10), cy = 48 + jit(rand, 8), s = 24 + rand() * 10;
      stem(k, cx, cy + s * 0.6, { styles: ['zigzag', 'zigzag', 's', 'curve'] });
      const petal = k.ch([C.orange, C.yellow, C.red, C.pink, C.violet]);
      head(k, cx, cy, s, { petal, kinds: ['star', 'pointy', 'daisy', 'spiral', 'double'], middle: k.other(petal) });
      eyes(k, cx, cy - 2, 6 + rand() * 3, 4 + rand() * 2, C.ink, ['wide', 'spiral', 'one big']);
      mouth(k, cx, cy + 7, 5, C.ink, ['zigzag', 'o', 'grin']);
      // buzzing about it: jitters, steam, or a little cup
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
        const x = cx + (rand() < 0.5 ? -1 : 1) * 34, y = 124;
        k.path([[x - 9, y - 10], [x - 7, y + 8], [x + 7, y + 8], [x + 9, y - 10], [x - 9, y - 10]], 2, C.orange);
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
      const cx = 72 + jit(rand, 10), cy = 46 + jit(rand, 8), R = 22 + rand() * 14;
      // a stem that floats about, curling, with hardly any weight
      const curls = k.ch([1, 1.5, 2, 2.5]);
      const amp = 6 + rand() * 8;
      const from = 72 + jit(rand, 8);
      const pts = [];
      for (let i = 0; i <= 60; i++) {
        const t = i / 60;
        pts.push([from + (cx - from) * t + Math.sin(t * TAU * curls) * amp * (1 - t), GROUND + (cy + R * 0.9 - GROUND) * t]);
      }
      k.path(pts, 3, k.ch([C.green, C.leaf, C.sky]));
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
        k.path([...arc(R, 0), ...inner.reverse()], 3.2, glow);
      } else {
        k.ring(cx, cy, R, R, 0, 3.2, glow, 0.6);
        if (kind === 'ringed') k.ring(cx, cy, R * 1.6, R * 0.4, jit(rand, 0.4), 2.2, k.other(glow), 0.4);
      }
      // craters, and maybe a face
      for (let i = 0; i < k.num(1, 4); i++) k.ring(cx + side * jit(rand, R * 0.4) + side * R * 0.25, cy + jit(rand, R * 0.5), 1.5 + rand() * 2.5, 1.5 + rand() * 2.5, 0, 1.2, glow, 0.2);
      if (k.ch([false, true])) eyes(k, cx + side * R * 0.35, cy - 3, 3.5, 2.5, C.ink, ['happy', 'dots']);
      // stars about it
      const star = k.other(glow);
      for (let i = 0; i < k.num(1, 5); i++) {
        const a = rand() * TAU, d = R + 10 + rand() * 18;
        sparkle(k, cx + Math.cos(a) * d, Math.max(8, cy + Math.sin(a) * d), 3 + rand() * 3, star);
      }
    },
  },
  {
    id: 'hat',
    prompt: 'a flower wearing a tiny hat',
    draw(k) {
      const { rand } = k;
      const cx = 72 + jit(rand, 10), cy = 60 + jit(rand, 6), s = 16 + rand() * 8;
      stem(k, cx, cy + s * 0.8);
      head(k, cx, cy, s, { kinds: ['oval', 'round', 'pointy', 'daisy', 'double', 'star'] });
      // the hat, tipped a little, on top of the head
      const tilt = jit(rand, 0.35);
      const hx = cx + jit(rand, 3), hy = cy - s * 0.95;
      const put = (pts) => pts.map(([x, y]) => [hx + x * Math.cos(tilt) - y * Math.sin(tilt), hy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
      const hat = k.ch(['top hat', 'party', 'beanie', 'crown', 'cowboy', 'beret', 'propeller']);
      const col = k.ch([C.ink, C.red, C.violet, C.blue, C.orange, C.pink]);
      const band = k.other(col);
      const w = 9 + rand() * 4, h = 12 + rand() * 6;
      if (hat === 'top hat') {
        k.path(put([[-w * 1.8, 0], [w * 1.8, 0]]), 2.8, col);
        k.path(put([[-w, 0], [-w * 0.9, -h], [w * 0.9, -h], [w, 0]]), 2.8, col);
        k.path(put([[-w * 0.95, -3], [w * 0.95, -3]]), 2, band);
      } else if (hat === 'party') {
        k.path(put([[-w, 0], [0, -h * 1.5], [w, 0], [-w, 0]]), 2.6, col);
        k.dot(...put([[0, -h * 1.5 - 3]])[0], 3, band);
        k.path(put([[-w * 0.5, -h * 0.5], [w * 0.4, -h * 0.75]]), 1.6, band);
      } else if (hat === 'beanie') {
        const dome = [];
        for (let i = 0; i <= 16; i++) dome.push([Math.cos(Math.PI + (i / 16) * Math.PI) * w, Math.sin(Math.PI + (i / 16) * Math.PI) * h]);
        k.path(put(dome), 2.8, col);
        k.path(put([[-w - 1, 0], [w + 1, 0]]), 3.4, band);
        k.ring(...put([[0, -h - 4]])[0], 3.5, 3.5, 0, 2.2, band, 0.5);
      } else if (hat === 'crown') {
        k.path(put([[-w, 0], [-w, -h], [-w / 2, -h * 0.5], [0, -h * 1.2], [w / 2, -h * 0.5], [w, -h], [w, 0], [-w, 0]]), 2.4, C.yellow);
        k.dot(...put([[0, -h * 0.3]])[0], 2, band);
      } else if (hat === 'cowboy') {
        k.path(put([[-w * 2.2, -4], [-w * 1.6, 0], [w * 1.6, 0], [w * 2.2, -4]]), 2.8, col);
        k.path(put([[-w * 0.9, 0], [-w * 0.8, -h], [0, -h * 0.75], [w * 0.8, -h], [w * 0.9, 0]]), 2.8, col);
      } else if (hat === 'beret') {
        k.ring(...put([[0, -h * 0.35]])[0], w * 1.4, h * 0.45, tilt, 2.8, col, 0.5);
        k.path(put([[0, -h * 0.8], [1, -h * 1.1]]), 2, col);
      } else {
        const dome = [];
        for (let i = 0; i <= 16; i++) dome.push([Math.cos(Math.PI + (i / 16) * Math.PI) * w, Math.sin(Math.PI + (i / 16) * Math.PI) * h * 0.8]);
        k.path(put(dome), 2.6, col);
        k.path(put([[0, -h * 0.8], [0, -h * 1.2]]), 1.6, C.ink);
        k.path(put([[-w, -h * 1.3], [w, -h * 1.1]]), 2, band);
      }
    },
  },
  {
    id: 'sleepy',
    prompt: 'a very, very sleepy flower',
    draw(k) {
      const { rand } = k;
      const side = k.ch([-1, 1]);
      const pose = k.ch(['droop', 'lean', 'nod']);
      let hx, hy;
      const s = 12 + rand() * 6;
      if (pose === 'droop') {
        // the stem arches over, and the head hangs from its end
        const from = 72 - side * 14 + jit(rand, 4);
        const top = 38 + jit(rand, 8);
        const tip = [72 + side * (20 + rand() * 8), 66 + jit(rand, 6)];
        const pts = [];
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          pts.push([from + (tip[0] - from) * t, GROUND + (tip[1] - GROUND) * t - Math.sin(t * Math.PI) * (GROUND - top) * 0.75]);
        }
        k.path(pts, 3.2, k.ch(GREENS));
        hx = tip[0] + side * 3;
        hy = tip[1] + s;
      } else {
        // leaning or nodding: tipped right over to one side
        hx = 72 + side * (pose === 'lean' ? 30 : 16);
        hy = pose === 'lean' ? 86 : 62;
        stem(k, hx - side * s * 0.6, hy + s * 0.5, { styles: ['curve', 'lean'] });
      }
      head(k, hx, hy, s, { kinds: ['oval', 'round', 'daisy', 'double'], middles: ['ring', 'dot'] });
      // eyes shut, maybe a nightcap
      for (const e of [-1, 1]) k.path([[hx + e * 4 - 2, hy], [hx + e * 4, hy + 1.5], [hx + e * 4 + 2, hy]], 1.2, C.ink);
      if (k.ch([false, true])) {
        const c = k.ch([C.blue, C.violet, C.sky, C.red]);
        k.path([[hx - s * 0.7, hy - s * 0.6], [hx + side * s * 1.4, hy - s * 1.5], [hx + s * 0.7, hy - s * 0.6], [hx - s * 0.7, hy - s * 0.6]], 2.2, c);
        k.ring(hx + side * s * 1.5, hy - s * 1.55, 3, 3, 0, 1.8, C.yellow, 0.3);
      }
      // zzz, getting bigger
      let zx = hx - side * (s + 6), zy = hy - s - 12;
      const zc = k.ch([C.ink, C.blue, C.violet]);
      for (let i = 0, z = 4 + rand() * 2; i < k.num(2, 4); i++, z += 2) {
        k.path([[zx, zy], [zx + z, zy], [zx, zy + z], [zx + z, zy + z]], 1.4, zc);
        zx -= side * (z + 3);
        zy -= z + 3;
      }
      if (k.ch([false, true])) sparkle(k, 72 - side * 40, 18 + rand() * 10, 4, C.yellow);
    },
  },
  {
    id: 'circles',
    prompt: 'a flower made only of circles',
    draw(k) {
      const { rand } = k;
      const cx = 72 + jit(rand, 10), cy = 52 + jit(rand, 6), R = 14 + rand() * 10;
      // a stem of beads, or a plain one, and round leaves
      const green = k.ch(GREENS);
      if (k.ch([false, true])) {
        for (let y = GROUND - 3; y > cy + R + 4; y -= 6) k.ring(cx + Math.sin(y * 0.15) * 3, y, 2.4, 2.4, 0, 1.6, green, 0.2);
      } else stem(k, cx, cy + R + 6, { hex: green, leaves: 0 });
      for (let i = 0; i < k.num(0, 3); i++) k.ring(cx + (i % 2 ? -1 : 1) * (13 + rand() * 6), 100 + i * 12 + jit(rand, 4), 5 + rand() * 4, 5 + rand() * 4, 0, 2.4, green, 0.5);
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
        for (let f = 1, i = 0; f > 0.15; f -= 0.24, i++) k.ring(cx, cy, R * 1.3 * f, R * 1.3 * f, 0, 2.6, [a1, a2, a3][i % 3], 0.4);
      } else if (kind === 'cluster') {
        for (let i = 0; i < 9; i++) {
          const a = rand() * TAU, d = rand() * R;
          const rr = R * (0.25 + rand() * 0.35);
          k.ring(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rr, rr, 0, 2.2, [a1, a2, a3][i % 3], 0.3);
        }
      } else {
        for (let i = 0; i < 5; i++) {
          const x = cx + (i - 2) * R * 0.55, y = cy + (i % 2) * R * 0.45;
          k.ring(x, y, R * 0.45, R * 0.45, 0, 2.2, [a1, a2, a3, C.ink, C.green][i], 0.3);
        }
      }
      // bubbles floating up
      for (let i = 0; i < k.num(0, 5); i++) k.ring(cx + jit(rand, 40), 8 + rand() * 26, 1.5 + rand() * 3, 1.5 + rand() * 3, 0, 1.3, k.ch([a1, a2, a3]), 0.2);
    },
  },
  {
    id: 'shy',
    prompt: 'the shyest flower in the garden',
    draw(k) {
      const { rand } = k;
      const side = k.ch([-1, 1]);
      const hide = k.ch(['leaf', 'two leaves', 'petals', 'ground']);
      const s = 10 + rand() * 6;
      const green = k.ch(GREENS);
      const blush = k.ch([C.pink, C.red, C.orange]);
      let cx, cy;
      if (hide === 'ground') {
        // only just peeking up out of the ground
        const big = s * 1.6;
        cx = 72 + jit(rand, 16);
        cy = GROUND - 22;
        head(k, cx, cy, big, { kinds: ['round', 'oval', 'daisy'], middles: ['dot'] });
        k.dot(cx + side * 5, cy - 4, 2.2, C.ink);
        k.dot(cx + side * 11, cy + 2, 3, blush);
        // the ground it's hiding in, heaped up over the rest of it
        k.blob(cx, GROUND - 4, 44, 14, 0, green);
        return;
      }
      cx = 72 + side * 9 + jit(rand, 5);
      cy = 60 + jit(rand, 8);
      stem(k, cx, cy + s, { hex: green, leaves: 0 });
      head(k, cx, cy, s, { kinds: ['oval', 'round', 'pointy', 'daisy'], middles: ['dot', 'ring'] });
      k.dot(cx + side * 4, cy - 2, 1.8, C.ink);
      k.dot(cx + side * 9, cy + 2, 2.6, blush);
      if (hide === 'petals') {
        // covering its face with two big petal-hands
        for (const e of [-1, 1]) k.blob(cx + e * s * 0.45, cy + s * 0.2, s * 0.4, s * 0.75, e * 0.4, k.ch(BRIGHT));
        return;
      }
      // behind a huge leaf (or two), sprayed solid so it covers the rest
      const leaves = hide === 'two leaves' ? [-1, 1] : [-side];
      for (const e of leaves) {
        const lx = cx + e * 12, ly = cy + 12, rot = e < 0 ? Math.PI + 1.0 : -1.0;
        k.blob(lx, ly, 24 + rand() * 6, 13 + rand() * 3, rot, green);
        k.path([[lx - e * 16, ly + 14], [lx + e * 14, ly - 12]], 1.4, C.leaf);
      }
    },
  },
  {
    id: 'sea',
    prompt: 'a flower from the bottom of the sea',
    draw(k) {
      const { rand } = k;
      const cx = 72 + jit(rand, 10), by = 92 + jit(rand, 8);
      const kind = k.ch(['anemone', 'coral', 'jelly', 'kelp']);
      const a1 = k.ch([C.orange, C.pink, C.violet, C.red, C.yellow]), a2 = k.other(a1);
      if (kind === 'anemone') {
        for (const e of [-1, 1]) k.path(line([[cx + e * 6, GROUND], [cx + e * 4, by + 6]], rand, 0.4), 3.4, C.green);
        k.ring(cx, by, 16, 7, 0, 3, a1, 0.6);
        const n = k.num(6, 11);
        for (let i = 0; i < n; i++) {
          const a = -Math.PI + 0.35 + (i / (n - 1)) * (Math.PI - 0.7);
          const len = 26 + rand() * 20, ph = rand() * TAU;
          const pts = [];
          for (let j = 0; j <= 20; j++) {
            const t = j / 20, d = len * t, sway = Math.sin(t * 6 + ph) * 4 * t;
            pts.push([cx + Math.cos(a) * (14 + d) - Math.sin(a) * sway, by - 3 + Math.sin(a) * (6 + d) + Math.cos(a) * sway]);
          }
          k.path(pts, 2.4, a2);
          k.dot(...pts[pts.length - 1], 2.4, a1);
        }
      } else if (kind === 'coral') {
        const branch = (x, y, a, len, depth) => {
          const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
          k.path(line([[x, y], [x2, y2]], rand, 0.6, 8), 3.2 - depth * 0.5, a1);
          if (depth < 3) for (const d of [-0.45, 0.45]) branch(x2, y2, a + d + jit(rand, 0.15), len * 0.72, depth + 1);
          else k.dot(x2, y2, 2.4, a2);
        };
        branch(cx, GROUND, -Math.PI / 2 + jit(rand, 0.15), 32 + rand() * 8, 0);
      } else if (kind === 'jelly') {
        // a jellyfish-flower floating up off a thread
        const jy = 44 + jit(rand, 8), w = 20 + rand() * 8;
        k.path(line([[cx, GROUND], [cx + 4, jy + 50], [cx - 4, jy + 26]], rand, 1, 12), 1.6, C.green);
        const dome = [];
        for (let i = 0; i <= 20; i++) dome.push([cx + Math.cos(Math.PI + (i / 20) * Math.PI) * w, jy + Math.sin(Math.PI + (i / 20) * Math.PI) * w * 0.8]);
        k.path([...dome, [cx - w, jy]], 3, a1);
        for (let i = 0; i < 5; i++) {
          const x = cx - w * 0.8 + (i / 4) * w * 1.6;
          k.path(line([[x, jy], [x + 3, jy + 12], [x - 2, jy + 24]], rand, 1, 8), 1.6, a2);
        }
        eyes(k, cx, jy - w * 0.3, 5, 2.4, C.ink, ['dots', 'happy']);
      } else {
        // kelp, waving, with a shell at its foot
        for (let s = -1; s <= 1; s++) {
          const pts = [];
          const ph = rand() * TAU;
          for (let j = 0; j <= 30; j++) {
            const t = j / 30;
            pts.push([cx + s * 10 + Math.sin(t * 8 + ph) * 6, GROUND - t * (80 + rand() * 4)]);
          }
          k.path(pts, 3, s ? C.green : C.leaf);
        }
        const sx = cx + jit(rand, 14);
        k.path([[sx - 9, GROUND - 2], [sx, GROUND - 14], [sx + 9, GROUND - 2], [sx - 9, GROUND - 2]], 2, a1);
        for (const d of [-4, 0, 4]) k.path([[sx, GROUND - 13], [sx + d, GROUND - 2]], 1.2, a2);
      }
      // bubbles, and sometimes a fish
      for (let i = 0; i < k.num(1, 5); i++) k.ring(cx + jit(rand, 40), 10 + rand() * 28, 2 + rand() * 2.5, 2 + rand() * 2.5, 0, 1.3, C.sky, 0.2);
      if (k.ch([false, true])) {
        const fx = 20 + rand() * 104, fy = 20 + rand() * 30, d = k.ch([-1, 1]);
        k.ring(fx, fy, 7, 4, 0, 1.8, k.other(a1, a2), 0.3);
        k.path([[fx - d * 7, fy], [fx - d * 12, fy - 4], [fx - d * 12, fy + 4], [fx - d * 7, fy]], 1.6, k.other(a1, a2));
      }
    },
  },
  {
    id: 'creature',
    prompt: "a flower that's secretly a little creature",
    draw(k) {
      const { rand } = k;
      const cx = 72 + jit(rand, 10), cy = 52 + jit(rand, 6), s = 15 + rand() * 7;
      const body = k.ch([C.green, C.leaf, C.violet, C.orange]);
      const walk = k.ch(['legs', 'many legs', 'snail', 'hop']);
      if (walk === 'snail') {
        // a snail: the stem lies along the ground as its body, shell behind
        const d = k.ch([-1, 1]);
        k.path(line([[cx - d * 34, GROUND - 4], [cx + d * 10, GROUND - 4], [cx, cy + s]], rand, 0.6, 16), 3.4, body);
        const shx = cx - d * 22, shy = GROUND - 18;
        const pts = [];
        for (let i = 0; i <= 60; i++) pts.push([shx + Math.cos(i * 0.32) * i * 0.24, shy + Math.sin(i * 0.32) * i * 0.24]);
        k.path(pts, 2.4, k.ch(BRIGHT));
      } else {
        const n = walk === 'many legs' ? 4 : 2;
        for (let i = 0; i < n; i++) {
          const e = n === 2 ? (i ? 1 : -1) : -1.5 + i;
          const fx = cx + e * (9 + rand() * 4);
          const knee = walk === 'hop' ? [cx + e * 16, cy + s + 22] : [(cx + fx) / 2 + e * 3, (cy + s + GROUND) / 2];
          k.path(line([[cx + e * 3, cy + s * 0.9], knee, [fx, GROUND - 4]], rand, 0.6, 10), 2.8, body);
          k.ring(fx + Math.sign(e) * 4, GROUND - 3, 6, 2.6, 0, 2.2, body, 0.3);
        }
        // waving
        const e = k.ch([-1, 1]);
        k.path(line([[cx + e * 6, cy + s + 10], [cx + e * 22, cy + s + 2], [cx + e * 26, cy + s - 8]], rand, 0.5, 10), 2.2, body);
      }
      head(k, cx, cy, s, { kinds: ['oval', 'round', 'pointy', 'star', 'daisy', 'double'], middles: ['ring', 'ring'] });
      eyes(k, cx, cy - 3, 4.5, 3.2, C.ink);
      mouth(k, cx, cy + 4, 4, C.ink, ['smile', 'o', 'grin']);
      // and something else creaturely: antennae, horns, a tail
      const extra = k.ch(['antennae', 'none', 'horns', 'tail']);
      if (extra === 'antennae') for (const e of [-1, 1]) {
        k.path(line([[cx + e * 4, cy - s * 0.9], [cx + e * 12, cy - s * 1.7]], rand, 0.6, 8), 1.4, C.ink);
        k.dot(cx + e * 12, cy - s * 1.7, 2.2, C.ink);
      } else if (extra === 'horns') for (const e of [-1, 1]) k.path([[cx + e * 6, cy - s * 0.8], [cx + e * 9, cy - s * 1.4], [cx + e * 11, cy - s * 0.85]], 1.8, C.yellow);
      else if (extra === 'tail') {
        const e = k.ch([-1, 1]);
        k.path(line([[cx - e * 6, cy + s + 18], [cx - e * 28, cy + s + 26], [cx - e * 34, cy + s + 12]], rand, 1, 10), 2.2, body);
      }
    },
  },
  {
    id: 'love',
    prompt: "a flower that's head over heels in love",
    draw(k) {
      const { rand } = k;
      const kind = k.ch(['heart petals', 'heart head', 'two in love', 'arrow']);
      const red = k.ch([C.red, C.pink]), other = k.ch([C.pink, C.red, C.violet, C.orange].filter((c) => c !== red));
      if (kind === 'two in love') {
        // two flowers leaning in towards each other
        for (const e of [-1, 1]) {
          const hx = 72 + e * 16, hy = 52 + jit(rand, 6);
          const pts = [];
          const from = 72 + e * 26;
          for (let i = 0; i <= 30; i++) {
            const t = i / 30;
            pts.push([from + (hx - from) * t - e * Math.sin(t * Math.PI) * 10, GROUND + (hy + 12 - GROUND) * t]);
          }
          k.path(pts, 3, k.ch(GREENS));
          head(k, hx, hy, 12 + rand() * 3, { petal: e < 0 ? red : other, kinds: ['oval', 'round', 'pointy'] });
        }
        k.path(heart(72, 26, 12), 2, red);
        return;
      }
      const cx = 72 + jit(rand, 10), cy = 52 + jit(rand, 6), s = 16 + rand() * 6;
      stem(k, cx, cy + s * 0.8, { leaves: k.num(1, 2) });
      if (kind === 'heart head') {
        k.path(heart(cx, cy, s * 1.9), 3, red);
        eyes(k, cx, cy - 3, 5, 3, C.ink, ['happy', 'dots']);
        mouth(k, cx, cy + 4, 3, C.ink, ['smile']);
      } else {
        const n = k.num(4, 7);
        const rot = rand() * TAU;
        for (let i = 0; i < n; i++) {
          const a = rot + (i / n) * TAU;
          k.path(heart(cx + Math.cos(a) * s * 0.65, cy + Math.sin(a) * s * 0.65, s * 0.75, a - Math.PI / 2), 2.6, i % 2 && n % 2 === 0 ? other : red);
        }
        k.ring(cx, cy, 5, 5, 0, 2.6, C.yellow, 0.4);
        if (kind === 'arrow') {
          const a = jit(rand, 0.5) + Math.PI / 6;
          const x0 = cx - Math.cos(a) * 34, y0 = cy - Math.sin(a) * 34, x1 = cx + Math.cos(a) * 34, y1 = cy + Math.sin(a) * 34;
          k.path([[x0, y0], [x1, y1]], 1.6, C.ink);
          k.path([[x1 - Math.cos(a - 0.5) * 6, y1 - Math.sin(a - 0.5) * 6], [x1, y1], [x1 - Math.cos(a + 0.5) * 6, y1 - Math.sin(a + 0.5) * 6]], 1.6, C.ink);
        }
      }
      // little hearts floating off
      for (let i = 0; i < k.num(1, 5); i++) k.path(heart(72 + jit(rand, 50), 12 + rand() * 20, 6 + rand() * 5, jit(rand, 0.5)), 1.5, k.ch([red, other]));
    },
  },
  {
    id: 'rain',
    prompt: 'a flower ready for a rainy day',
    draw(k) {
      const { rand } = k;
      const cx = 72 + jit(rand, 10), cy = 48 + jit(rand, 6), R = 24 + rand() * 12;
      const kind = k.ch(['umbrella', 'cloud', 'drops', 'boots']);
      const col = k.ch([C.yellow, C.red, C.pink, C.orange, C.violet, C.sky]);
      if (kind === 'umbrella') {
        // the stem is the handle, hooked at the bottom
        k.path(line([[cx, cy], [cx + jit(rand, 2), GROUND - 14]], rand, 0.5), 3, k.ch(GREENS));
        k.path([[cx, GROUND - 14], [cx + 2, GROUND - 6], [cx - 6, GROUND - 3], [cx - 10, GROUND - 8]], 3, C.green);
        const dome = [];
        for (let i = 0; i <= 30; i++) dome.push([cx + Math.cos(Math.PI + (i / 30) * Math.PI) * R, cy + Math.sin(Math.PI + (i / 30) * Math.PI) * R * 0.75]);
        const n = k.num(3, 6);
        const hem = [];
        for (let j = 0; j < n; j++) for (let i = 0; i <= 8; i++) hem.push([cx + R - ((j + i / 8) / n) * 2 * R, cy + Math.sin((i / 8) * Math.PI) * 5]);
        k.path([...dome, ...hem], 3.2, col);
        for (let j = 1; j < n; j++) k.path([[cx, cy - R * 0.75], [cx + R - (j / n) * 2 * R, cy + 2]], 1.6, col);
      } else if (kind === 'cloud') {
        // a flower under its own little cloud
        stem(k, cx, cy + 30);
        head(k, cx, cy + 22, 12 + rand() * 4, { kinds: ['oval', 'round', 'daisy'] });
        const cyy = cy - 14;
        for (const [dx, dy, r] of [[-14, 2, 9], [0, -4, 12], [14, 2, 9], [-6, 6, 8], [8, 6, 8]]) k.ring(cx + dx, cyy + dy, r, r * 0.8, 0, 2.4, C.sky, 0.4);
        for (let i = 0; i < k.num(3, 6); i++) {
          const x = cx - 16 + i * 7 + jit(rand, 2), y = cyy + 16 + rand() * 6;
          k.path([[x, y], [x - 1.5, y + 5]], 1.4, C.blue);
        }
      } else if (kind === 'drops') {
        // petals that are raindrops
        stem(k, cx, cy + 14);
        const n = k.num(5, 8), rot = rand() * TAU;
        for (let i = 0; i < n; i++) {
          const a = rot + (i / n) * TAU, d = 14;
          const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
          const p = 9;
          k.path([[x + Math.cos(a) * p, y + Math.sin(a) * p], [x + Math.cos(a + 1.8) * p * 0.45, y + Math.sin(a + 1.8) * p * 0.45], [x - Math.cos(a) * p * 0.5, y - Math.sin(a) * p * 0.5], [x + Math.cos(a - 1.8) * p * 0.45, y + Math.sin(a - 1.8) * p * 0.45], [x + Math.cos(a) * p, y + Math.sin(a) * p]], 2.2, k.ch([C.sky, C.blue]));
        }
        k.dot(cx, cy, 5, col);
      } else {
        // wellies on, under the stem, standing in a puddle
        stem(k, cx, cy + 14, { leaves: 1 });
        head(k, cx, cy, 14 + rand() * 4, { kinds: ['oval', 'round', 'pointy', 'double'] });
        k.ring(cx, GROUND - 2, 30, 4, 0, 2, C.sky, 0.6);
        for (const e of [-1, 1]) {
          const bx = cx + e * 8;
          k.path([[bx - 4, GROUND - 22], [bx - 4, GROUND - 4], [bx + e * 7, GROUND - 4], [bx + e * 7, GROUND - 9], [bx + 4, GROUND - 10], [bx + 4, GROUND - 22]], 2.2, col);
        }
      }
      // raindrops all about
      for (let d = 0; d < k.num(3, 8); d++) {
        const x = 14 + rand() * 116, y = 8 + rand() * 30;
        if (Math.abs(x - cx) < R && y > cy - R) continue;
        k.path([[x, y], [x - 2, y + 5], [x, y + 7], [x + 2, y + 5], [x, y]], 1.3, C.sky);
      }
    },
  },
];

const byId = new Map(THEMES.map((t) => [t.id, t]));

// The theme of a day: one after another, a new one each local day.
export function themeOn(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return THEMES[((day % THEMES.length) + THEMES.length) % THEMES.length];
}

// The theme in use here: today's, unless another's been picked in dev mode.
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
    // its head's kind and colours, and the theme's own picks, make it what it is
    const sig = `${k.sig.join('.')}|${k.colors.join('')}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ pixels, colors: k.colors });
  }
  return out;
}
