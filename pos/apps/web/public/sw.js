/* Service worker kasir 2M Sembako: halaman kasir tetap terbuka saat internet putus.
   - File statis Next (/_next/static): cache dulu.
   - Halaman /kasir dan GET API sesi/katalog/shift: jaringan dulu, cadangan dari cache. */
const VERSION = 'kasir-v1';
const API_CACHE = [/^\/api\/auth\/me$/, /^\/api\/sales\/catalog/, /^\/api\/sales\/shifts\/current/];

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(VERSION).then((c) => c.add('/kasir').catch(() => undefined))); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith(caches.open(VERSION).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
  } else if (url.pathname === '/kasir' || (req.mode === 'navigate' && url.pathname.startsWith('/kasir'))) {
    e.respondWith(networkFirst(req));
  } else if (API_CACHE.some((re) => re.test(url.pathname))) {
    e.respondWith(networkFirst(req));
  }
});
