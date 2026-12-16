// Stamps index.html with a version for every script and the stylesheet, so a
// browser never puts an old page together with new scripts (or the other way
// round) right after the site is updated. GitHub Pages lets browsers keep each
// file for 10 minutes, each on its own clock; an old index.html with a new
// js/album.js is a blank page.
//
// Each file's version is a hash of what's in it: the stylesheet and
// js/main.js get it in their links, every other module through an import map
// (the modules import each other by their plain names, so nothing else
// changes). Only files that changed get a new address; the rest stay cached.
//
//   node tools/stamp.mjs        before pushing to the site

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = (file) => crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, file))).digest('hex').slice(0, 10);

const page = path.join(ROOT, 'index.html');
let html = fs.readFileSync(page, 'utf8');
const nl = html.includes('\r\n') ? '\r\n' : '\n';

const modules = fs.readdirSync(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')).sort();
const imports = Object.fromEntries(modules.map((f) => [`./js/${f}`, `./js/${f}?v=${version(`js/${f}`)}`]));
const map = [
  '  <!-- the version of every script, written by tools/stamp.mjs (run it before pushing) -->',
  '  <script type="importmap">',
  JSON.stringify({ imports }, null, 2).split('\n').map((l) => `  ${l}`).join(nl),
  '  </script>',
].join(nl);

const START = '  <!-- the version of every script';
if (html.includes(START)) {
  html = html.replace(/  <!-- the version of every script[\s\S]*?<\/script>/, map);
} else {
  // before anything else in the head that loads a module
  html = html.replace(/(  <link rel="stylesheet")/, `${map}${nl}$1`);
}
html = html.replace(/href="style\.css(\?v=\w+)?"/, `href="style.css?v=${version('style.css')}"`);
html = html.replace(/src="js\/main\.js(\?v=\w+)?"/, `src="js/main.js?v=${version('js/main.js')}"`);
fs.writeFileSync(page, html);
console.log(`stamped index.html: ${modules.length} scripts and the stylesheet`);
