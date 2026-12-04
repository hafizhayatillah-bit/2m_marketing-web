/**
 * Aturan kunci login: gagal N kali berturut-turut -> akun terkunci M menit.
 * Fungsi murni; penyimpanan dilakukan oleh AuthService.
 */
export interface LockoutState {
  failedLoginCount: number;
  lockedUntil: Date | null;
}

export interface LockoutPolicy {
  maxAttempts: number;
  lockMinutes: number;
}

export function isLocked(state: LockoutState, now: Date): boolean {
  return !!state.lockedUntil && state.lockedUntil.getTime() > now.getTime();
}

/** Sisa menit terkunci (dibulatkan ke atas), 0 kalau tidak terkunci. */
export function minutesLeft(state: LockoutState, now: Date): number {
  if (!isLocked(state, now)) return 0;
  return Math.ceil((state.lockedUntil!.getTime() - now.getTime()) / 60000);
}

/** State baru setelah login gagal. Kunci lama yang sudah lewat dianggap reset. */
export function afterFailure(state: LockoutState, policy: LockoutPolicy, now: Date): LockoutState {
  const expired = !!state.lockedUntil && state.lockedUntil.getTime() <= now.getTime();
  const count = (expired ? 0 : state.failedLoginCount) + 1;
  if (count >= policy.maxAttempts) {
    return { failedLoginCount: count, lockedUntil: new Date(now.getTime() + policy.lockMinutes * 60000) };
  }
  return { failedLoginCount: count, lockedUntil: null };
}

export function afterSuccess(): LockoutState {
  return { failedLoginCount: 0, lockedUntil: null };
}
