/** Aturan kiosk, toko online, dan pembayaran (murni, tanpa database/jaringan). */
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

// ---- Lokasi: stok & harga toko online ikut cabang terdekat dalam radius ----
const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface GeoBranch { id: string; lat: number | null; lng: number | null; radiusKm: number; ecomEnabled?: boolean }
/** Cabang terdekat yang jangkauannya mencakup pembeli. null = di luar jangkauan semua cabang. */
export function nearestBranch<T extends GeoBranch>(branches: T[], at: { lat: number; lng: number }): { branch: T; km: number } | null {
  let best: { branch: T; km: number } | null = null;
  for (const b of branches) {
    if (b.lat == null || b.lng == null || b.ecomEnabled === false) continue;
    const km = distanceKm(at, { lat: b.lat, lng: b.lng });
    if (km <= b.radiusKm && (!best || km < best.km)) best = { branch: b, km };
  }
  return best;
}

// ---- Pairing kiosk: kode 6 digit sekali pakai ----
export const newPairCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const hashCode = (s: string) => createHash('sha256').update(s).digest('hex');

export interface PairLock { fails: number; lockedUntil: number }
export const PAIR_MAX_FAILS = 5;
export const PAIR_LOCK_SECONDS = 30;
/** 5 kali salah -> terkunci 30 detik. */
export function pairAttempt(state: PairLock, ok: boolean, now: number): { state: PairLock; allowed: boolean; waitSeconds: number } {
  if (state.lockedUntil > now) return { state, allowed: false, waitSeconds: Math.ceil((state.lockedUntil - now) / 1000) };
  if (ok) return { state: { fails: 0, lockedUntil: 0 }, allowed: true, waitSeconds: 0 };
  const fails = state.fails + 1;
  return fails >= PAIR_MAX_FAILS
    ? { state: { fails: 0, lockedUntil: now + PAIR_LOCK_SECONDS * 1000 }, allowed: true, waitSeconds: 0 }
    : { state: { fails, lockedUntil: 0 }, allowed: true, waitSeconds: 0 };
}

// ---- Midtrans ----
/** signature_key notifikasi = SHA512(order_id + status_code + gross_amount + ServerKey). */
export function midtransSignature(orderId: string, statusCode: string, grossAmount: string, serverKey: string): string {
  return createHash('sha512').update(orderId + statusCode + grossAmount + serverKey).digest('hex');
}
export function verifyMidtransSignature(n: { order_id?: string; status_code?: string; gross_amount?: string; signature_key?: string }, serverKey: string): boolean {
  if (!n.order_id || !n.status_code || !n.gross_amount || !n.signature_key) return false;
  const a = Buffer.from(midtransSignature(n.order_id, n.status_code, n.gross_amount, serverKey));
  const b = Buffer.from(n.signature_key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type PayState = 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED';
/** Status Midtrans -> status internal. Lunas hanya settlement (+ fraud_status accept bila ada). */
export function mapMidtrans(status: string, fraud?: string): PayState {
  if (status === 'settlement' && (!fraud || fraud === 'accept')) return 'PAID';
  if (status === 'expire') return 'EXPIRED';
  if (status === 'deny' || status === 'cancel' || status === 'failure') return 'FAILED';
  return 'PENDING';
}

// ---- Pesanan ----
export type OrderStatus = 'MENUNGGU_BAYAR' | 'DIBAYAR' | 'DISIAPKAN' | 'SIAP_DIAMBIL' | 'DIKIRIM' | 'SELESAI' | 'BATAL' | 'KEDALUWARSA';
const ON: Record<OrderStatus, OrderStatus[]> = {
  MENUNGGU_BAYAR: ['DIBAYAR', 'BATAL', 'KEDALUWARSA'],
  DIBAYAR: ['DISIAPKAN', 'BATAL'],
  DISIAPKAN: ['SIAP_DIAMBIL', 'DIKIRIM', 'BATAL'],
  SIAP_DIAMBIL: ['SELESAI'],
  DIKIRIM: ['SELESAI'],
  SELESAI: [], BATAL: [], KEDALUWARSA: [],
};
export const canOrder = (from: OrderStatus, to: OrderStatus) => ON[from].includes(to);
/** Batal setelah dibayar butuh refund manual/gateway. */
export const needsRefund = (from: OrderStatus, to: OrderStatus) => to === 'BATAL' && from !== 'MENUNGGU_BAYAR';

/** Ongkir: gratis bila subtotal mencapai ambang (0 = tidak ada gratis ongkir). Ambil di toko = 0. */
export function deliveryFee(fulfilment: 'AMBIL' | 'ANTAR', subtotal: number, flat: number, freeAbove: number): number {
  if (fulfilment === 'AMBIL') return 0;
  return freeAbove > 0 && subtotal >= freeAbove ? 0 : flat;
}
