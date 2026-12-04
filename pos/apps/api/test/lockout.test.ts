import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterFailure, afterSuccess, isLocked, minutesLeft } from '../src/auth/lockout';

const policy = { maxAttempts: 5, lockMinutes: 15 };
const t0 = new Date('2026-11-26T08:00:00Z');
const plus = (min: number) => new Date(t0.getTime() + min * 60000);

test('gagal 4 kali belum terkunci, kali ke-5 terkunci 15 menit', () => {
  let s = { failedLoginCount: 0, lockedUntil: null as Date | null };
  for (let i = 1; i <= 4; i++) {
    s = afterFailure(s, policy, t0);
    assert.equal(s.failedLoginCount, i);
    assert.equal(isLocked(s, t0), false);
  }
  s = afterFailure(s, policy, t0);
  assert.equal(isLocked(s, t0), true);
  assert.equal(s.lockedUntil!.getTime(), plus(15).getTime());
  assert.equal(minutesLeft(s, plus(1)), 14);
});

test('setelah 15 menit kunci terbuka dan hitungan mulai lagi', () => {
  const locked = { failedLoginCount: 5, lockedUntil: plus(15) };
  assert.equal(isLocked(locked, plus(15)), false);
  const next = afterFailure(locked, policy, plus(16));
  assert.equal(next.failedLoginCount, 1);
  assert.equal(next.lockedUntil, null);
});

test('login berhasil mereset hitungan', () => {
  assert.deepEqual(afterSuccess(), { failedLoginCount: 0, lockedUntil: null });
});
