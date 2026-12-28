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
const sizes = Object.entries(res.metafile.outputs).map(([p, o]) => `${p.split('/').pop()} ${(o.bytes / 1024).toFixed(0)}KB`);
console.log('built', entry, sizes.join(', '));
