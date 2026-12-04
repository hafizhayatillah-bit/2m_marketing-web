/**
 * Aturan murni UX kiosk (WP-09): keypad jumlah (#7), peringatan "Masih belanja?" (#8), hitung mundur bayar (#10).
 * Tanpa React/DOM, dites dari `apps/api/test/kiosk-ux.test.ts`.
 */

/** Diam sebelum peringatan "Masih belanja?" (detik): bawaan dan batas yang boleh diatur per cabang. */
export const IDLE_DETIK_BAWAAN = 90;
export const IDLE_DETIK_MIN = 30;
export const IDLE_DETIK_MAKS = 600;
/** Hitung mundur peringatan sebelum keranjang dikosongkan (detik). */
export const IDLE_HITUNG_MUNDUR = 15;

/** Nilai `idleDetik` yang aman: bulat, antara 30 dan 600; selain angka → 90. */
export function idleDetikOf(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return IDLE_DETIK_BAWAAN;
  return Math.min(IDLE_DETIK_MAKS, Math.max(IDLE_DETIK_MIN, Math.round(n)));
}

export type FaseIdle = 'aktif' | 'peringatan' | 'habis';

/**
 * Status diam: `aktif` (belum waktunya), `peringatan` (hitung mundur, `sisa` detik), atau `habis` (kosongkan keranjang).
 * `diamMs` = sudah berapa lama tidak ada sentuhan; `batasDetik` = diam sebelum peringatan.
 */
export function statusIdle(diamMs: number, batasDetik: number, hitungDetik = IDLE_HITUNG_MUNDUR): { fase: FaseIdle; sisa: number } {
  const lewat = diamMs - batasDetik * 1000;
  if (lewat < 0) return { fase: 'aktif', sisa: 0 };
  const sisa = hitungDetik - Math.floor(lewat / 1000);
  return sisa <= 0 ? { fase: 'habis', sisa: 0 } : { fase: 'peringatan', sisa };
}

export interface KetikAngka { nilai: string; segar: boolean; terpotong: boolean }

/**
 * Satu ketukan di keypad jumlah. Ketukan angka pertama menggantikan angka lama (`segar`); angka di atas `maks`
 * langsung dipotong ke `maks` (`terpotong` → tampilkan "Stok hanya N"). `hapus` menghapus satu angka.
 */
export function ketikAngka(nilai: string, segar: boolean, tombol: string, maks: number): KetikAngka {
  if (tombol === 'hapus') return { nilai: nilai.slice(0, -1), segar: false, terpotong: false };
  const mentah = (segar ? '' : nilai) + tombol;
  const n = Math.min(Number(mentah), Math.max(0, maks));
  return { nilai: n === 0 ? '' : String(n), segar: false, terpotong: Number(mentah) > maks };
}

/** Sisa detik sampai `expiresAt` (tidak negatif). */
export function sisaDetik(expiresAt: string | null | undefined, now: number): number {
  const t = expiresAt ? Date.parse(expiresAt) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.ceil((t - now) / 1000)) : 0;
}

/** Detik → "m:ss". */
export function mmss(detik: number): string {
  const s = Math.max(0, Math.floor(detik));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
