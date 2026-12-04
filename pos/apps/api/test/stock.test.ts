import { test } from 'node:test';
import assert from 'node:assert/strict';
import { available, canReserve, expiresAt, nextStatus, opnameDelta, sellable, toBase, wasteDelta } from '../src/stock/stock-rules';

test('stok tersedia = fisik - tahan', () => assert.equal(available({ onHand: 20, reserved: 6 }), 14));
test('toko online menyisakan buffer 5', () => {
  const b = { onHand: 20, reserved: 6 };
  assert.equal(sellable(b, 'KASIR'), 14);
  assert.equal(sellable(b, 'ECOMMERCE'), 9);
  assert.equal(sellable({ onHand: 3, reserved: 0 }, 'ECOMMERCE'), 0);
});
test('reserve ditolak bila melebihi tersedia atau qty tidak valid', () => {
  const b = { onHand: 10, reserved: 4 };
  assert.equal(canReserve(b, 6, 'KASIR'), true);
  assert.equal(canReserve(b, 7, 'KASIR'), false);
  assert.equal(canReserve(b, 0, 'KASIR'), false);
  assert.equal(canReserve(b, 1.5, 'KASIR'), false);
});
test('masa tahan per channel', () => {
  const t = new Date('2026-01-01T00:00:00Z');
  assert.equal(expiresAt(t, 'KIOSK').getTime() - t.getTime(), 15 * 60_000);
  assert.equal(expiresAt(t, 'KASIR').getTime() - t.getTime(), 30 * 60_000);
});
test('transisi idempoten', () => {
  assert.deepEqual(nextStatus('HELD', 'commit'), { status: 'COMMITTED', changed: true });
  assert.deepEqual(nextStatus('COMMITTED', 'release'), { status: 'COMMITTED', changed: false });
  assert.deepEqual(nextStatus('RELEASED', 'commit'), { status: 'RELEASED', changed: false });
});
test('opname, tidak layak jual, konversi', () => {
  assert.equal(opnameDelta(10, 7), -3);
  assert.equal(opnameDelta(10, 12), 2);
  assert.throws(() => opnameDelta(10, -1));
  assert.equal(wasteDelta(4), -4);
  assert.throws(() => wasteDelta(0));
  assert.equal(toBase(3, 12), 36);
});
