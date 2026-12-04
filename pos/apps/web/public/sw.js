/* Service worker 2M Sembako.
   Kasir: halaman kasir tetap terbuka saat internet putus.
   - File statis Next (/_next/static): cache dulu.
   - Halaman /kasir dan GET API sesi/katalog/shift: jaringan dulu, cadangan dari cache.
   Kiosk swalayan (WP-06), cache terpisah "kiosk-v1":
   - Halaman /kiosk: jaringan dulu, cadangan dari cache; tanpa cadangan → layar offline yang mencoba lagi.
   - File statis yang diminta halaman kiosk disimpan di cache kiosk. Logo: jaringan dulu.
   - /api/* kiosk TIDAK pernah di-cache. */
const VERSION = 'kasir-v1';
const KIOSK = 'kiosk-v1';
const KIOSK_HALAMAN = '/kiosk/';
const API_CACHE = [/^\/api\/auth\/me$/, /^\/api\/sales\/catalog/, /^\/api\/sales\/shifts\/current/];

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(VERSION).then((c) => c.add('/kasir').catch(() => undefined))); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== KIOSK).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req);
    if (hit) return hit;
    return new Response(JSON.stringify({ message: 'Offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

// ---------- Kiosk ----------
const bolehKiosk = (p) => p === KIOSK_HALAMAN || p === '/logo-2m.png' || p.startsWith('/_next/static/');

async function dariKiosk(e) {
  if (!e.clientId) return false;
  const c = await self.clients.get(e.clientId);
  return !!c && new URL(c.url).pathname.startsWith('/kiosk');
}

// Respons hasil redirect tidak boleh dipakai untuk navigasi, jadi tidak disimpan.
const layak = (res) => res && res.ok && !res.redirected && res.type === 'basic';

async function statis(e, req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    const copy = res.clone();
    e.waitUntil(dariKiosk(e).then((k) => caches.open(k ? KIOSK : VERSION)).then((c) => c.put(req, copy)).catch(() => undefined));
  }
  return res;
}

const HALAMAN_OFFLINE = '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="15"><title>Kiosk sedang offline</title>'
  + '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#eef2fb;color:#1b2a4e;text-align:center}main{padding:24px}h1{font-size:30px;margin:0 0 8px}p{font-size:18px;color:#56648a;margin:0}</style></head>'
  + '<body><main><h1>Kiosk sedang offline</h1><p>Menunggu internet tersambung. Layar mencoba lagi otomatis.</p></main></body></html>';

async function halamanKiosk(req) {
  const cache = await caches.open(KIOSK);
  try {
    const res = await fetch(req);
    if (layak(res)) cache.put(KIOSK_HALAMAN, res.clone());
    return res;
  } catch {
    const hit = await cache.match(KIOSK_HALAMAN);
    if (hit) return hit;
    return new Response(HALAMAN_OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

async function logoKiosk(e, req) {
  if (!(await dariKiosk(e))) return fetch(req);
  const cache = await caches.open(KIOSK);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put('/logo-2m.png', res.clone());
    return res;
  } catch {
    return (await cache.match('/logo-2m.png')) || Response.error();
  }
}

// Halaman kiosk meminta: simpan /kiosk/ + file statis yang sudah dimuat. File statis lama (deploy sebelumnya) dibuang.
async function simpanKiosk(urls) {
  const cache = await caches.open(KIOSK);
  const daftar = urls.filter((u) => typeof u === 'string' && u.startsWith('/') && bolehKiosk(new URL(u, self.location.origin).pathname));
  await Promise.all(daftar.map(async (u) => {
    try {
      if (u !== KIOSK_HALAMAN && u !== '/logo-2m.png' && (await cache.match(u))) return;
      const res = await fetch(u, { cache: 'no-cache' });
      if (layak(res)) await cache.put(u, res);
    } catch { /* offline: pakai yang sudah ada */ }
  }));
  const statisSekarang = new Set(daftar.filter((u) => u.startsWith('/_next/static/')));
  if (statisSekarang.size === 0) return;
  for (const r of await cache.keys()) {
    const u = new URL(r.url);
    if (u.pathname.startsWith('/_next/static/') && !statisSekarang.has(u.pathname + u.search)) await cache.delete(r);
  }
}

self.addEventListener('message', (e) => {
  const d = e.data;
  if (d && d.type === 'kiosk-simpan' && Array.isArray(d.urls)) e.waitUntil(simpanKiosk(d.urls));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith(statis(e, req));
  } else if (url.pathname === '/kasir' || (req.mode === 'navigate' && url.pathname.startsWith('/kasir'))) {
    e.respondWith(networkFirst(req));
  } else if (API_CACHE.some((re) => re.test(url.pathname))) {
    e.respondWith(networkFirst(req));
  } else if (req.mode === 'navigate' && url.pathname.startsWith('/kiosk')) {
    e.respondWith(halamanKiosk(req));
  } else if (url.pathname === '/logo-2m.png') {
    e.respondWith(logoKiosk(e, req));
  }
});
