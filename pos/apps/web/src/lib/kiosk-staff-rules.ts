/** Aturan murni panel staf kiosk (WP-08). Tanpa React/DOM, dites dari `apps/api/test/kiosk-staff-web.test.ts`. */

/** Logo di-tap 5× (dalam 3 detik) atau ditekan-tahan 1,5 detik → keypad PIN staf. */
export const TAP_LOGO = 5;
export const TAP_LOGO_MS = 3000;
export const TAHAN_LOGO_MS = 1500;
/** Tombol ⚙ ditekan 7× (dalam 5 detik) → keypad PIN lepas pairing. */
export const TAP_GEAR = 7;
export const TAP_GEAR_MS = 5000;
/** Panel staf / keypad tertutup sendiri kalau tidak disentuh selama ini. */
export const PANEL_DIAM_MS = 60_000;
export const PIN_DIAM_MS = 30_000;
/** Panel staf memuat ulang daftar pesanan. */
export const PANEL_MUAT_MS = 4000;

/** Ketukan beruntun: hanya ketukan dalam jendela waktu yang dihitung. `cukup` = jumlah tercapai (riwayat dikosongkan). */
export function ketuk(riwayat: number[], now: number, jumlah: number, jendelaMs: number): { riwayat: number[]; cukup: boolean } {
  const r = [...riwayat.filter((t) => now - t < jendelaMs), now];
  return r.length >= jumlah ? { riwayat: [], cukup: true } : { riwayat: r, cukup: false };
}

/** Sisa waktu sesi staf "m:ss". */
export function sisaSesi(expiresAt: string, now: number): string {
  const s = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Ringkasan barang satu baris: "2× Beras 5 kg, 1× Minyak". */
export function ringkasBarang(items: { name?: string; qty?: number }[] | undefined): string {
  return (items ?? []).map((l) => `${Number(l.qty) || 0}× ${l.name || 'Barang'}`).join(', ');
}

export const LABEL_STATUS: Record<string, string> = {
  MENUNGGU_BAYAR: 'Menunggu bayar', DIBAYAR: 'Lunas', SELESAI: 'Lunas', BATAL: 'Dibatalkan', KEDALUWARSA: 'Kedaluwarsa',
};
