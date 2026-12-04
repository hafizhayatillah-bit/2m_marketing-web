/**
 * Pencarian barang di kiosk (#6, WP-09). Murni (tanpa React/DOM), dites dari `apps/api/test/kiosk-ux.test.ts`.
 * Port dari `kiosk-web/src/lib/search.ts`, disesuaikan ke bentuk katalog POS (stok ada di `units[].available`).
 */

/** Huruf kecil, tanpa aksen, spasi dirapikan. */
export const normalisasi = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/** Kata-kata yang diketik (sudah dinormalisasi). */
export const kataCari = (q: string) => normalisasi(q).split(' ').filter(Boolean);

/** Batas panjang teks yang boleh diketik di keyboard layar. */
export const CARI_MAKS = 30;

interface Cari { name: string; category?: string | null; units: { available: number }[] }

/**
 * Setiap kata yang diketik harus ada di nama atau kategori, urutan bebas: "5 kg beras" ketemu "Beras Premium 5 kg".
 * Urutan hasil: nama diawali teks yang diketik, lalu ada kata di nama yang diawali kata pertama, lalu sisanya;
 * yang ada stok duluan. Kotak kosong mengembalikan daftar apa adanya (urutan katalog).
 */
export function cariBarang<T extends Cari>(daftar: T[], query: string): T[] {
  const ks = kataCari(query);
  if (ks.length === 0) return daftar;
  const penuh = ks.join(' ');
  const pertama = ks[0] ?? '';
  const hasil: { p: T; rank: number; ada: boolean }[] = [];
  for (const p of daftar) {
    const nama = normalisasi(p.name);
    const jerami = `${nama} ${normalisasi(p.category ?? '')}`;
    if (!ks.every((k) => jerami.includes(k))) continue;
    const rank = nama.startsWith(penuh) ? 0 : nama.split(' ').some((w) => w.startsWith(pertama)) ? 1 : 2;
    hasil.push({ p, rank, ada: p.units.some((u) => u.available > 0) });
  }
  return hasil
    .sort((a, b) => a.rank - b.rank || Number(b.ada) - Number(a.ada) || a.p.name.localeCompare(b.p.name, 'id'))
    .map((h) => h.p);
}

/** Satu huruf tanpa aksen/kapital, dengan panjang tetap satu (kalau tidak bisa, huruf kecil biasa). */
function satuHuruf(ch: string): string {
  const n = ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return n.length === 1 ? n : ch.toLowerCase();
}

/**
 * Pecah teks jadi potongan `[teks, cocok?]` untuk menebalkan kata yang dicari. Pencocokan per huruf dengan
 * normalisasi yang menjaga panjang teks, jadi nama dengan aksen tetap benar.
 */
export function bagianSorot(teks: string, query: string): [string, boolean][] {
  const ks = kataCari(query);
  if (ks.length === 0) return [[teks, false]];
  const kecil = Array.from(teks, satuHuruf).join('');
  const kena = new Array<boolean>(teks.length).fill(false);
  for (const k of ks) {
    for (let dari = 0; ;) {
      const i = kecil.indexOf(k, dari);
      if (i < 0) break;
      for (let j = i; j < i + k.length; j++) kena[j] = true;
      dari = i + k.length;
    }
  }
  const out: [string, boolean][] = [];
  for (let i = 0; i < teks.length; i++) {
    const on = kena[i] === true;
    const akhir = out[out.length - 1];
    if (akhir && akhir[1] === on) akhir[0] += teks.charAt(i);
    else out.push([teks.charAt(i), on]);
  }
  return out;
}
