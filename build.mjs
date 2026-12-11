// Baut docs/index.html (für GitHub Pages): eine einzige Datei mit CSS, VexFlow und App-Code.
// Dazu manifest, Service Worker und Icons für die Installation als App.
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const out = new URL('./docs/', import.meta.url);
mkdirSync(out, { recursive: true });

// Adressen der beiden Teile: Aufnahme-Studio (GitHub Pages) und Claude-Ansicht (Notenerkennung)
const APP_URL = process.env.APP_URL || 'https://benjamin081509.github.io/blaskapelle-studio/';
const CLAUDE_URL = process.env.CLAUDE_URL || 'https://claude.ai/artifact/UGtFmARKErJgEEqn4z5B5M';

const app = await esbuild.build({
  define: { __APP_URL__: JSON.stringify(APP_URL), __CLAUDE_URL__: JSON.stringify(CLAUDE_URL) },
  entryPoints: [new URL('./js/main.js', import.meta.url).pathname],
  bundle: true, format: 'iife', minify: true, write: false, target: ['es2020', 'safari15'],
  loader: { '.wjs': 'text', '.mp3': 'base64' }, legalComments: 'none', charset: 'utf8',
});
const appJs = app.outputFiles[0].text;
const css = (await esbuild.transform(read('./css/app.css'), { loader: 'css', minify: true, target: ['safari15', 'chrome100'] })).code;
const vexflow = read('./lib/vexflow.js');

const safeJs = s => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--').replace(/\uFFFD/g, '\\ufffd');
const safeCss = s => s.replace(/<\/(style)/gi, '<\\/$1');
const notice = '/* Blaskapelle Studio. Enthält VexFlow (MIT, (c) 2010 Mohit Muthanna Cheppudira). Lizenztext: LICENSES.txt */\n';

const head = `<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icon-192.png">`;

let html = read('./index.html');
const put = (marker, text) => { const i = html.indexOf(marker); if (i < 0) throw new Error('Marker fehlt: ' + marker); html = html.slice(0, i) + text + html.slice(i + marker.length); };
put('<!--MANIFEST-->', head);
put('/*CSS*/', safeCss(css));
put('/*VEXFLOW*/', safeJs(vexflow));
put('/*APP*/', notice + safeJs(appJs));
writeFileSync(new URL('index.html', out), html);

const hash = createHash('sha1').update(html).digest('hex').slice(0, 10);
writeFileSync(new URL('sw.js', out), `// Offline-Unterstützung (Netzwerk zuerst, sonst Zwischenspeicher)
const C = 'blaskapelle-${hash}';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; })
    .catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('index.html'))));
});
`);

writeFileSync(new URL('manifest.webmanifest', out), JSON.stringify({
  name: 'Blaskapelle Studio', short_name: 'Blaskapelle', lang: 'de', start_url: './#noten', scope: './', display: 'standalone',
  orientation: 'any', background_color: '#0f1a14', theme_color: '#1f3d2b',
  description: 'Flügelhorn-Noten fotografieren, Stimmen für die ganze Blaskapelle erzeugen und alles selbst einspielen.',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
  ],
}, null, 2));

writeFileSync(new URL('icon.svg', out), read('./assets/icon.svg'));
for (const f of ['icon-192.png', 'icon-512.png']) if (existsSync(new URL('./assets/' + f, import.meta.url))) copyFileSync(new URL('./assets/' + f, import.meta.url), new URL(f, out));
writeFileSync(new URL('.nojekyll', out), '');
writeFileSync(new URL('LICENSES.txt', out), 'Blaskapelle Studio verwendet VexFlow 4.2.5 (MIT):\n\n' + read('./lib/VEXFLOW-LICENSE.txt')
  + '\n\nDie gesprochenen Zahlen zum Einzählen (eins bis sechs) wurden mit der Sprachausgabe SVOX Pico (Apache License 2.0) erzeugt.\n');

console.log(`docs/index.html ${(html.length / 1024).toFixed(0)} KB (App ${(appJs.length / 1024).toFixed(0)} KB, CSS ${(css.length / 1024).toFixed(0)} KB)`);
