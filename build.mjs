// Build: bundle src/main.ts with esbuild, inline JS + CSS into dist/index.html,
// write manifest, service worker (offline cache) and PNG icons (generated, no deps).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';

const dev = process.argv.includes('--dev');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

const res = await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2020', 'firefox100', 'chrome100'],
  minify: !dev,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'warning',
});
let js = res.outputFiles[0].text;
// never let "</script" appear inside the inline script
js = js.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/style.css', 'utf8');
const tpl = readFileSync('src/index.html', 'utf8');
const html = tpl.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
writeFileSync('dist/index.html', html);

const version = createHash('sha256').update(html).digest('hex').slice(0, 12);

writeFileSync('dist/manifest.webmanifest', JSON.stringify({
  name: 'Sheep Happens',
  short_name: 'Sheep Happens',
  description: 'A tiny physics destruction sandbox.',
  start_url: './',
  scope: './',
  display: 'fullscreen',
  orientation: 'landscape',
  background_color: '#7ec8f0',
  theme_color: '#7ec8f0',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2));

writeFileSync('dist/sw.js', `// Offline cache for Sheep Happens (build ${version})
const CACHE = 'sheep-happens-${version}';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match('./index.html')))
  );
});
`);

// --- icon: a sheep face on a sky-blue rounded square, rasterised with 4x supersampling
function icon(size) {
  const ss = 4, S = size * ss;
  const px = new Float32Array(size * size * 4);
  const shapes = [];
  const C = (cx, cy, r, col) => shapes.push({ t: 'c', cx, cy, r, col });
  const E = (cx, cy, rx, ry, col) => shapes.push({ t: 'e', cx, cy, rx, ry, col });
  // background handled separately; then wool, head, eyes
  const wool = [255, 255, 255], dark = [43, 38, 34], sky = [126, 200, 240], grass = [111, 191, 74];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    C(0.5 + Math.cos(a) * 0.24, 0.5 + Math.sin(a) * 0.2, 0.13, wool);
  }
  C(0.5, 0.5, 0.25, wool);
  E(0.5, 0.56, 0.15, 0.18, dark);
  E(0.33, 0.48, 0.09, 0.04, dark);
  E(0.67, 0.48, 0.09, 0.04, dark);
  C(0.44, 0.53, 0.035, [255, 255, 255]);
  C(0.56, 0.53, 0.035, [255, 255, 255]);
  C(0.445, 0.535, 0.017, dark);
  C(0.555, 0.535, 0.017, dark);
  E(0.5, 0.68, 0.04, 0.025, [244, 166, 179]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S, v = (y + 0.5) / S;
    // rounded square
    const r = 0.18, qx = Math.max(Math.abs(u - 0.5) - (0.5 - r), 0), qy = Math.max(Math.abs(v - 0.5) - (0.5 - r), 0);
    if (Math.hypot(qx, qy) > r) continue;
    let col = v > 0.82 ? grass : sky;
    for (const s of shapes) {
      const inside = s.t === 'c' ? (u - s.cx) ** 2 + (v - s.cy) ** 2 <= s.r * s.r : ((u - s.cx) / s.rx) ** 2 + ((v - s.cy) / s.ry) ** 2 <= 1;
      if (inside) col = s.col;
    }
    const i = (Math.floor(y / ss) * size + Math.floor(x / ss)) * 4;
    px[i] += col[0]; px[i + 1] += col[1]; px[i + 2] += col[2]; px[i + 3] += 255;
  }
  const n = ss * ss;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4, a = px[i + 3] / n;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const k = a > 0 ? 255 / (px[i + 3]) : 0;
      raw[o] = Math.round(px[i] * k); raw[o + 1] = Math.round(px[i + 1] * k); raw[o + 2] = Math.round(px[i + 2] * k); raw[o + 3] = Math.round(a);
    }
  }
  const crcT = new Int32Array(256).map((_, c) => { for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
writeFileSync('dist/icon-192.png', icon(192));
writeFileSync('dist/icon-512.png', icon(512));
console.log(`built dist/index.html (${(html.length / 1024).toFixed(0)} KB), version ${version}`);
