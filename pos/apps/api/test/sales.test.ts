import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canRefund, closeDiff, creditAllowed, expectedCash, invoiceNo, offlineNo, settle, subtotalOf, totalWithRounding } from '../src/sales/sales-rules';

test('pembulatan total ke atas Rp100', () => {
  assert.deepEqual(totalWithRounding(12_345), { total: 12_400, rounding: 55 });
  assert.deepEqual(totalWithRounding(12_400), { total: 12_400, rounding: 0 });
  assert.deepEqual(totalWithRounding(12_345, 345), { total: 12_000, rounding: 0 });
  assert.throws(() => totalWithRounding(1000, 2000));
  assert.equal(subtotalOf([{ qty: 2, unitPrice: 5000 }, { qty: 1, unitPrice: 2500 }]), 12_500);
});
test('pembayaran: kembalian hanya dari tunai', () => {
  assert.deepEqual(settle(12_400, [{ method: 'TUNAI', amount: 20_000 }], false), { change: 7_600, cashKept: 12_400, piutang: 0 });
  assert.throws(() => settle(12_400, [{ method: 'QRIS', amount: 20_000 }], false));
  assert.throws(() => settle(12_400, [{ method: 'TUNAI', amount: 10_000 }], false));
  assert.throws(() => settle(12_400, [{ method: 'PIUTANG', amount: 12_400 }], false));
  assert.deepEqual(settle(12_400, [{ method: 'TUNAI', amount: 5_000 }, { method: 'PIUTANG', amount: 7_400 }], true).piutang, 7_400);
});
test('blokir piutang', () => {
  assert.equal(creditAllowed({ limit: 1000, outstanding: 800, hasOverdue: false }, 300).ok, false);
  assert.equal(creditAllowed({ limit: 1000, outstanding: 100, hasOverdue: true }, 10).reason, 'Ada tagihan lewat jatuh tempo');
  assert.equal(creditAllowed({ limit: 1000, outstanding: 500, hasOverdue: false }, 500).ok, true);
});
test('kas laci & selisih', () => {
  const e = expectedCash({ openingCash: 500_000, cashSales: 1_200_000, cashIn: 50_000, cashOut: 20_000, deposit: 1_000_000, cashRefunds: 30_000 });
  assert.equal(e, 700_000);
  assert.deepEqual(closeDiff(e, 698_000), { diff: -2_000, needsReason: false });
  assert.deepEqual(closeDiff(e, 690_000), { diff: -10_000, needsReason: true });
});
test('retur & nomor invoice', () => {
  assert.equal(canRefund('TUNAI', false), false);
  assert.equal(canRefund('QRIS', false), true);
  assert.equal(canRefund('PIUTANG', true), false);
  assert.equal(invoiceNo('8345001', new Date('2026-11-26T05:00:00Z'), 7), 'INV-8345001-20261126-0007');
  assert.equal(offlineNo('K1', 3), 'OFL-K1-0003');
});
