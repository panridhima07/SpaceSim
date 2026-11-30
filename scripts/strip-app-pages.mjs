// Removes internal pages (admin, presentation), their chunks and slide images from the native web
// assets after `cap sync` copies them, so they are not shipped in the APK/AAB/IPA.
// Usage: node scripts/strip-app-pages.mjs [android|ios]   (default android)
// No-op (exit 0) when nothing is there.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(here), '..');
const targets = {
  android: path.join(root, 'android', 'app', 'src', 'main', 'assets', 'public'),
  ios: path.join(root, 'ios', 'App', 'App', 'public'),
};
const defaultDir = targets.android;

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
/** Normalised relative asset paths ("assets/x.js", "slide.jpg") referenced by an HTML string. */
function refs(html) {
  const out = new Set();
  for (const m of html.matchAll(/(?:src|href)\s*=\s*["']([^"'#?]+)["']/g)) {
    const p = m[1].replace(/^\.?\//, '');
    if (!/^[a-z]+:|^\/\//i.test(p) && /\.[a-z0-9]+$/i.test(p)) out.add(p);
  }
  return out;
}

/** Removes admin/presentation pages, their chunks and slide images under `dir`; returns removed file paths. */
export function stripAppPages(dir = defaultDir) {
  const removed = [];
  const rm = (f) => {
    if (fs.existsSync(f)) {
      fs.rmSync(f, { force: true });
      removed.push(f);
    }
  };
  const assets = path.join(dir, 'assets');
  const list = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => fs.statSync(path.join(d, f)).isFile()) : []);

  // Candidates: what only the presentation page references, plus admin-*/presentation-* chunks
  // and the slide images. Read before the pages are deleted.
  const kept = new Set();
  for (const page of ['index.html', 'landing.html', 'parts.html']) for (const r of refs(read(path.join(dir, page)))) kept.add(r);
  const candidates = new Set();
  for (const r of refs(read(path.join(dir, 'presentation.html')))) {
    if (r.endsWith('.html') || kept.has(r)) continue;
    if (/^assets\/[^/]+\.(js|css)$/.test(r) || /slide1_space_panel/.test(r)) candidates.add(r);
  }
  for (const f of list(assets)) if (/^(admin-|presentation-|slide1_space_panel.*\.jpg$)/.test(f)) candidates.add(`assets/${f}`);
  for (const f of list(dir)) if (/^slide1_space_panel.*\.jpg$/.test(f)) candidates.add(f);

  // A chunk the app itself still loads (a shared or dynamically imported module) must stay: keep
  // any candidate whose file name appears in a file that is not being removed.
  const survivors = [
    ...list(dir).filter((f) => /\.(html|js|css)$/.test(f) && f !== 'admin.html' && f !== 'presentation.html'),
    ...list(assets).filter((f) => /\.(js|css)$/.test(f)).map((f) => `assets/${f}`),
  ].filter((f) => !candidates.has(f));
  const corpus = survivors.map((f) => read(path.join(dir, f))).join('\n');
  for (const c of candidates) {
    if (/\.(js|css)$/.test(c) && corpus.includes(path.posix.basename(c))) continue;
    rm(path.join(dir, c));
  }
  rm(path.join(dir, 'admin.html'));
  rm(path.join(dir, 'presentation.html'));

  // Drop deleted paths from the built-in OTA hash manifest, if one was copied.
  if (removed.length) {
    const gone = new Set(removed.map((f) => path.relative(dir, f).split(path.sep).join('/')));
    for (const d of [dir, assets]) {
      const hf = path.join(d, 'ota-builtin-hashes.json');
      if (!fs.existsSync(hf)) continue;
      let data;
      try {
        data = JSON.parse(fs.readFileSync(hf, 'utf8'));
      } catch {
        console.warn(`strip-app-pages: ${hf} is not valid JSON; left as it is`);
        continue;
      }
      const holder = data && typeof data.files === 'object' && data.files ? data.files : data;
      if (!holder || typeof holder !== 'object') continue;
      let changed = false;
      for (const k of Object.keys(holder)) {
        if (gone.has(k.replace(/^\.?\//, ''))) {
          delete holder[k];
          changed = true;
        }
      }
      if (changed) fs.writeFileSync(hf, JSON.stringify(data, null, 2));
    }
  }
  return removed;
}

// Windows paths differ in drive-letter case between shells, so compare without case there.
const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
if (process.argv[1] && samePath(path.resolve(process.argv[1]), here)) {
  const platform = process.argv[2] ?? 'android';
  if (!targets[platform]) {
    console.error('usage: strip-app-pages.mjs [android|ios]');
    process.exit(1);
  }
  const removed = stripAppPages(targets[platform]);
  console.log(`strip-app-pages (${platform}): removed ${removed.length} file(s)`);
}
