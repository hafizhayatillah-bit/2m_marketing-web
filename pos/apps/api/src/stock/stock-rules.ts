/** Aturan stok murni (tanpa database): dipakai service dan dites terpisah. */

export type Channel = 'KASIR' | 'KIOSK' | 'ECOMMERCE';
export type ReservationStatus = 'HELD' | 'COMMITTED' | 'RELEASED';

export interface Balance { onHand: number; reserved: number }

/** Masa tahan stok (menit) per channel; bisa diubah di Pengaturan. */
export const DEFAULT_LOCK_TTL_MIN: Record<Channel, number> = { KASIR: 30, KIOSK: 15, ECOMMERCE: 30 };
/** Cadangan stok yang tidak dijual online agar tidak kehabisan di toko fisik. */
export const DEFAULT_ECOM_BUFFER = 5;

export const available = (b: Balance) => b.onHand - b.reserved;

/** Stok yang boleh dijual di channel tertentu. Toko online menyisakan buffer. */
export function sellable(b: Balance, channel: Channel, ecomBuffer = DEFAULT_ECOM_BUFFER): number {
  const a = available(b) - (channel === 'ECOMMERCE' ? ecomBuffer : 0);
  return Math.max(0, a);
}

export function canReserve(b: Balance, qty: number, channel: Channel, ecomBuffer = DEFAULT_ECOM_BUFFER): boolean {
  return Number.isInteger(qty) && qty > 0 && sellable(b, channel, ecomBuffer) >= qty;
}

export function expiresAt(now: Date, channel: Channel, ttl = DEFAULT_LOCK_TTL_MIN): Date {
  return new Date(now.getTime() + ttl[channel] * 60_000);
}

/** Transisi status tahan: hanya HELD yang boleh berubah; sisanya diam (idempoten). */
export function nextStatus(cur: ReservationStatus, action: 'commit' | 'release'): { status: ReservationStatus; changed: boolean } {
  if (cur !== 'HELD') return { status: cur, changed: false };
  return { status: action === 'commit' ? 'COMMITTED' : 'RELEASED', changed: true };
}

export type MovementType =
  | 'PEMBELIAN' | 'PENJUALAN' | 'RETUR_JUAL' | 'TRANSFER_KELUAR' | 'TRANSFER_MASUK'
  | 'PENYESUAIAN' | 'OPNAME' | 'STOK_TIDAK_LAYAK';

/** Selisih opname = hitungan fisik - stok sistem. */
export const opnameDelta = (system: number, counted: number): number => {
  if (!Number.isInteger(counted) || counted < 0) throw new Error('Hitungan harus bilangan bulat >= 0');
  return counted - system;
};

/** Stok tidak layak jual (rusak/kedaluwarsa/hilang) harus mengurangi stok. */
export const wasteDelta = (qty: number): number => {
  if (!Number.isInteger(qty) || qty <= 0) throw new Error('Jumlah harus > 0');
  return -qty;
};

/** Konversi ke satuan dasar. */
export const toBase = (qty: number, conversion: number): number => {
  if (!Number.isInteger(qty) || qty <= 0 || !Number.isInteger(conversion) || conversion < 1) throw new Error('Jumlah/konversi tidak valid');
  return qty * conversion;
};
