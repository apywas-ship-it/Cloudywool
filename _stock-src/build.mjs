// Builds src/ into the site folder: /stock/app.js, /stock/app.css and /stock/index.html.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';

const OUT = process.env.OUT || '/home/claude/cloudywool/stock';
mkdirSync(OUT, { recursive: true });

const res = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: true,
  sourcemap: false,
  target: ['es2019', 'safari13'],
  outdir: OUT + '/js',
  entryNames: 'app-[hash]',
  chunkNames: 'c-[hash]',
  metafile: true,
  legalComments: 'none',
  logLevel: 'warning',
});

// Remove bundles from older builds.
const keep = new Set(Object.keys(res.metafile.outputs).map((p) => p.split('/').pop()));
for (const f of readdirSync(OUT + '/js')) if (!keep.has(f)) unlinkSync(OUT + '/js/' + f);
const entry = Object.entries(res.metafile.outputs).find(([, o]) => o.entryPoint)[0].split('/').pop();

const css = readFileSync('src/style.css', 'utf8');
const cssHash = createHash('sha1').update(css).digest('hex').slice(0, 10);
writeFileSync(OUT + '/app.css', css);

const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>مخزون Cloudy Wool</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://*.googleapis.com wss://*.firebaseio.com https://*.firebaseio.com http://127.0.0.1:9099 http://127.0.0.1:8085 ws://127.0.0.1:8085; frame-src https://cloudywool-stock.firebaseapp.com; worker-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'">
<meta name="theme-color" content="#FAF4EC">
<meta name="apple-mobile-web-app-title" content="مخزون CW">
<link rel="icon" href="icon.png">
<link rel="apple-touch-icon" href="icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Quicksand:wght@600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="app.css?v=${cssHash}">
</head>
<body>
<div id="app" class="wrap"><p class="loading">جاري التحميل…</p></div>
<noscript><p style="text-align:center">يلزم تشغيل JavaScript.</p></noscript>
<script type="module" src="js/${entry}"></script>
</body>
</html>
`;
writeFileSync(OUT + '/index.html', html);
// Offline: a small service worker keeps the app's files on the phone. The page itself is fetched
// fresh when there is a signal; the hashed files never change, so they are served from the copy.
const files = ['./', 'index.html', 'app.css?v=' + cssHash, 'icon.png', 'mark.png', ...Object.keys(res.metafile.outputs).map((p) => 'js/' + p.split('/').pop())];
const version = createHash('sha1').update(files.join('|')).digest('hex').slice(0, 10);
writeFileSync(OUT + '/sw.js', `// Cloudy Wool stock: keeps the app's files for offline use. Version ${version}.
const CACHE = 'cw-stock-${version}';
const FILES = ${JSON.stringify(files)};
const FONTS = /^https:\\/\\/fonts\\.(googleapis|gstatic)\\.com\\//;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('cw-stock-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin && url.pathname.startsWith(new URL('./', self.location).pathname);
  if (req.mode === 'navigate' && same) {
    // the page: fresh when online, the saved copy when not
    e.respondWith(fetch(req).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put('index.html', c)); return r; })
      .catch(() => caches.match('index.html')));
    return;
  }
  if (same || FONTS.test(req.url)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CACHE).then((x) => x.put(req, c)); }
      return r;
    })));
  }
});
`);
const sizes = Object.entries(res.metafile.outputs).map(([p, o]) => `${p.split('/').pop()} ${(o.bytes / 1024).toFixed(0)}KB`);
console.log('built', entry, sizes.join(', '));
