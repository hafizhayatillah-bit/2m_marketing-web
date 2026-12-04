/** Aturan kiosk offline + katalog berkala (murni, dites di apps/api/test/kiosk-offline.test.ts). */

/** Sinyal hidup ke `POST /api/kiosk/ping`. Perangkat Kiosk menganggap Online kalau terlihat < 120 detik. */
export const PING_MS = 60_000;

/** Jeda perbarui katalog: 60 detik saat keranjang kosong, 15 detik saat ada isi, 10 detik saat offline (coba ulang). */
export function jedaKatalog(adaIsi: boolean, offline: boolean): number {
  if (offline) return 10_000;
  return adaIsi ? 15_000 : 60_000;
}

/** Gagal karena jaringan (status 0 = fetch gagal) atau server/proxy tidak bisa dihubungi (5xx) → dianggap offline. */
export function dianggapOffline(status: number | undefined): boolean {
  return status === 0 || (typeof status === 'number' && status >= 500);
}

export interface KUnit { unitName: string; price: number; available: number }
export interface KProd { id: string; units: KUnit[] }
export interface KLine { productId: string; name: string; unit: KUnit; qty: number }

/**
 * Sesuaikan keranjang dengan katalog terbaru: harga & stok satuan diperbarui,
 * jumlah dipotong kalau stok turun, baris dihapus kalau barang habis/tidak dijual lagi.
 * Mengembalikan array yang sama kalau tidak ada yang berubah (tidak memicu render ulang).
 */
export function potongKeranjang<L extends KLine>(cart: L[], prods: KProd[]): { cart: L[]; pesan: string } {
  if (cart.length === 0) return { cart, pesan: '' };
  const byId = new Map(prods.map((p) => [p.id, p]));
  const catatan: string[] = [];
  let berubah = false;
  const next: L[] = [];
  for (const l of cart) {
    const u = byId.get(l.productId)?.units.find((x) => x.unitName === l.unit.unitName);
    const stok = u ? Math.max(0, Math.floor(u.available)) : 0;
    if (stok <= 0) { berubah = true; catatan.push(`${l.name} habis`); continue; }
    const qty = Math.min(l.qty, stok);
    if (qty < l.qty) catatan.push(`${l.name} tinggal ${stok}`);
    const sama = qty === l.qty && u!.price === l.unit.price && u!.available === l.unit.available;
    if (sama) { next.push(l); continue; }
    berubah = true;
    next.push({ ...l, qty, unit: { ...l.unit, price: u!.price, available: u!.available } });
  }
  if (!berubah) return { cart, pesan: '' };
  return { cart: next, pesan: catatan.length ? `Stok berubah: ${catatan.join(', ')}. Keranjang sudah disesuaikan.` : '' };
}
