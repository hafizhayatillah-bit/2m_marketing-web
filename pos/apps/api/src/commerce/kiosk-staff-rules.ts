/** Aturan panel staf kiosk & lepas pairing pakai PIN (WP-08). Murni, tanpa database. */
import { canAccessBranch, canDoAction, type AccessUser, type ActionRule } from '../common/access';

/** Izin aksi "Konfirmasi bayar kiosk". Bawaan: Kepala Cabang (Superadmin selalu boleh). */
export const KIOSK_CONFIRM_ACTION = 'kiosk.confirm_payment';
export const STAFF_PIN_MAX_FAILS = 5;
export const STAFF_PIN_LOCK_SECONDS = 60;
/** Sesi panel staf: 5 menit sejak PIN benar, lalu wajib PIN lagi. */
export const STAFF_SESSION_MS = 5 * 60_000;

export interface PinLock { fails: number; lockedUntil: number }

/** Sisa detik terkunci (0 = tidak terkunci). */
export function pinLockedFor(state: PinLock | undefined, now: number): number {
  return state && state.lockedUntil > now ? Math.ceil((state.lockedUntil - now) / 1000) : 0;
}

/** PIN salah: tambah hitungan; salah ke-5 langsung terkunci 1 menit. Setelah kunci lewat, hitungan mulai dari 0. */
export function pinFailed(state: PinLock | undefined, now: number): PinLock {
  const fails = (state && state.lockedUntil === 0 ? state.fails : 0) + 1;
  return fails >= STAFF_PIN_MAX_FAILS ? { fails: 0, lockedUntil: now + STAFF_PIN_LOCK_SECONDS * 1000 } : { fails, lockedUntil: 0 };
}

/** Panel staf: karyawan aktif yang punya akses ke cabang perangkat **dan** izin Konfirmasi bayar kiosk. */
export function canOpenStaffPanel(user: AccessUser, branchId: string, rule: ActionRule | null | undefined): boolean {
  return canAccessBranch(user, branchId) && canDoAction(user, rule);
}

/** Lepas pairing: Kepala Cabang cabang perangkat atau Superadmin (Kasir tidak, walau punya izin konfirmasi). */
export function canUnpairKiosk(user: AccessUser, branchId: string): boolean {
  return (user.role === 'SUPERADMIN' || user.role === 'KEPALA_CABANG') && canAccessBranch(user, branchId);
}

/** PIN Saya: Kepala Cabang & Superadmin selalu; Kasir hanya kalau punya izin Konfirmasi bayar kiosk. */
export function canSetPin(user: AccessUser, rule: ActionRule | null | undefined): boolean {
  if (!user.isActive) return false;
  return user.role !== 'KASIR' || canDoAction(user, rule);
}

/**
 * Dua karyawan bisa bertemu di kiosk yang sama (cakupan cabang beririsan), jadi PIN mereka tidak boleh sama:
 * panel staf harus tahu persis siapa yang menandai lunas.
 */
export function pinScopeOverlap(a: AccessUser, b: AccessUser): boolean {
  const all = (u: AccessUser) => u.role === 'SUPERADMIN' || u.allBranches;
  if (all(a) || all(b)) return true;
  return a.branchIds.some((x) => b.branchIds.includes(x));
}
