/** Kiosk offline (WP-06): katalog terakhir di localStorage + service worker untuk halaman /kiosk. Hanya dipakai saat swalayan. */

export const KATALOG_KEY = 'kiosk-katalog';

export interface KatalogTersimpan<T> { at: number; prods: T[] }

let terakhir = '';

/** Simpan katalog terakhir (dilewati kalau isinya sama dengan yang terakhir disimpan). */
export function simpanKatalog<T>(prods: T[]) {
  try {
    const isi = JSON.stringify(prods);
    if (isi === terakhir) return;
    localStorage.setItem(KATALOG_KEY, JSON.stringify({ at: Date.now(), prods }));
    terakhir = isi;
  } catch { /* penyimpanan penuh/diblokir: kiosk tetap jalan, hanya tanpa cadangan */ }
}

export function bacaKatalog<T>(): KatalogTersimpan<T> | null {
  try {
    const raw = localStorage.getItem(KATALOG_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<KatalogTersimpan<T>>;
    if (!Array.isArray(v.prods)) return null;
    return { at: Number(v.at) || 0, prods: v.prods };
  } catch { return null; }
}

export function hapusKatalog() {
  terakhir = '';
  try { localStorage.removeItem(KATALOG_KEY); } catch { /* abaikan */ }
}

/**
 * Pasang service worker (file yang sama dengan kasir, cache terpisah `kiosk-v1`), lalu minta SW
 * menyimpan halaman /kiosk/ dan semua file /_next/static yang sudah dimuat halaman ini.
 * Tanpa langkah ini, kiosk yang baru pertama dibuka belum punya cadangan sampai dibuka ulang.
 */
export function pasangSwKiosk() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then((reg) => {
      const urls = new Set<string>(['/kiosk/', '/logo-2m.png']);
      const tambah = (href: string | null) => {
        if (!href) return;
        try { const u = new URL(href, location.href); if (u.origin === location.origin && u.pathname.startsWith('/_next/static/')) urls.add(u.pathname + u.search); } catch { /* abaikan */ }
      };
      for (const e of performance.getEntriesByType('resource')) tambah(e.name);
      document.querySelectorAll<HTMLScriptElement>('script[src]').forEach((s) => tambah(s.getAttribute('src')));
      document.querySelectorAll<HTMLLinkElement>('link[href]').forEach((l) => tambah(l.getAttribute('href')));
      reg.active?.postMessage({ type: 'kiosk-simpan', urls: [...urls] });
    })
    .catch(() => undefined);
}
