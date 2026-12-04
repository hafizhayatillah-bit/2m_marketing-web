import type { Role } from '../common/roles';

/** Pengaturan toko per cabang (Kiosk › Pengaturan Kiosk & Pembayaran). */
export interface StoreCfg {
  online: boolean;
  kiosk: boolean;
  /** Kiosk swalayan (tanpa petugas). Fitur kunci layar, offline, cetak struk, panel PIN mengikuti ini. */
  swalayan: boolean;
  /** Cetak struk otomatis di kiosk setelah lunas (WP-07). Kalau belum pernah diatur, ikut `swalayan`. */
  cetakStrukKiosk: boolean;
  /** Diam berapa detik sebelum kiosk bertanya "Masih belanja?" (WP-09). Bawaan 90, boleh 30–600. */
  idleDetik: number;
  ambil: boolean;
  antar: boolean;
  jam: string;
  minOrder: number;
  akses: 'Semua' | 'Hanya terdaftar';
}
export const DEFAULT_STORE: StoreCfg = { online: true, kiosk: true, swalayan: false, cetakStrukKiosk: false, idleDetik: 90, ambil: true, antar: true, jam: '07.00–21.00', minOrder: 0, akses: 'Semua' };

type StoreJson = { branches?: Record<string, Partial<StoreCfg>> } | null | undefined;

/**
 * Setelan satu cabang, digabung dengan bawaan. `swalayan` hanya `true` kalau tersimpan persis `true`.
 * `cetakStrukKiosk` yang belum pernah diatur (bukan boolean) mengikuti `swalayan`.
 */
export function storeFor(store: unknown, branchId?: string): StoreCfg {
  const saved = branchId ? ((store as StoreJson)?.branches?.[branchId] ?? {}) : {};
  const swalayan = saved.swalayan === true;
  const cetakStrukKiosk = typeof saved.cetakStrukKiosk === 'boolean' ? saved.cetakStrukKiosk : swalayan;
  return { ...DEFAULT_STORE, ...saved, swalayan, cetakStrukKiosk, idleDetik: idleDetikOf(saved.idleDetik) };
}

/** Batas diam kiosk yang aman: bulat, 30–600 detik; selain angka → 90 (cermin `kiosk-ux-rules.ts` di web). */
export function idleDetikOf(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return 90;
  return Math.min(600, Math.max(30, Math.round(n)));
}

/** Lebar kertas struk kiosk yang didukung (mm). */
export const PAPER_MM = [58, 80] as const;
export type PaperMm = (typeof PAPER_MM)[number];
/** Nilai lebar kertas yang aman: selain 80 dianggap 58 (bawaan). */
export function paperMmOf(v: unknown): PaperMm {
  return Number(v) === 80 ? 80 : 58;
}

export interface SwalayanChange { branchId: string; from: boolean; to: boolean }

/** Cabang yang nilai `swalayan`-nya berubah antara setelan lama dan baru. */
export function swalayanChanges(prev: unknown, next: unknown): SwalayanChange[] {
  const ids = new Set([...Object.keys((prev as StoreJson)?.branches ?? {}), ...Object.keys((next as StoreJson)?.branches ?? {})]);
  const out: SwalayanChange[] = [];
  for (const id of ids) {
    const from = storeFor(prev, id).swalayan, to = storeFor(next, id).swalayan;
    if (from !== to) out.push({ branchId: id, from, to });
  }
  return out;
}

/** Hanya Superadmin yang boleh menyalakan/mematikan kiosk swalayan. */
export function canChangeSwalayan(role: Role): boolean {
  return role === 'SUPERADMIN';
}

/**
 * Toko online bawaan POS (WP-10) hanya buka kalau `shop_enabled` tersimpan persis `true`.
 * Setelan yang belum ada atau bukan boolean dianggap tutup, supaya lupa mengisi tidak membuka toko.
 */
export function shopEnabled(value: unknown): boolean {
  return value === true;
}
