import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aging, baseCost, canTransition, checkPayment, costWarning, isFullyReceived, orderedTotal, payableStatus, receivable, receivedTotal, urm } from '../src/purchase/po-rules';

const lines = [
  { qty: 10, unitCost: 5000, receivedQty: 10, conversion: 1 },
  { qty: 5, unitCost: 20000, receivedQty: 3, conversion: 12 },
];
test('alur status PO', () => {
  assert.equal(canTransition('DRAFT', 'DIAJUKAN'), true);
  assert.equal(canTransition('DIAJUKAN', 'DISETUJUI'), true);
  assert.equal(canTransition('DISETUJUI', 'DIAJUKAN'), false);
  assert.equal(canTransition('SELESAI', 'DIBATALKAN'), false);
});
test('total pesanan vs diterima (hutang ikut qty diterima)', () => {
  assert.equal(orderedTotal(lines), 150000);
  assert.equal(receivedTotal(lines), 110000);
  assert.equal(isFullyReceived(lines), false);
});
test('penerimaan tidak boleh melebihi pesanan', () => {
  assert.equal(receivable(lines[1]!, 2), 2);
  assert.throws(() => receivable(lines[1]!, 3));
  assert.throws(() => receivable(lines[1]!, 0));
});
test('URM = (modal baru - lama) x stok lama', () => {
  assert.equal(urm(1000, 1200, 50), 10000);
  assert.equal(urm(1200, 1000, 50), -10000);
  assert.equal(urm(1000, 1200, -5), 0);
  assert.equal(baseCost(20000, 12), 1667);
});
test('peringatan biaya', () => {
  assert.equal(costWarning(1000, 1101, 2000), 'NAIK_10');
  assert.equal(costWarning(1000, 1100, 2000), null);
  assert.equal(costWarning(1000, 2000, 2000), 'DI_ATAS_HARGA_JUAL');
});
test('pembayaran hutang', () => {
  assert.equal(payableStatus(100, 0), 'BELUM');
  assert.equal(payableStatus(100, 40), 'SEBAGIAN');
  assert.equal(payableStatus(100, 100), 'LUNAS');
  assert.throws(() => checkPayment(100, 60, 50));
  assert.doesNotThrow(() => checkPayment(100, 60, 40));
});
test('umur hutang', () => {
  const now = new Date('2026-11-26T00:00:00Z');
  assert.equal(aging(null, now), 'BELUM_JATUH_TEMPO');
  assert.equal(aging(new Date('2026-12-01T00:00:00Z'), now), 'BELUM_JATUH_TEMPO');
  assert.equal(aging(new Date('2026-11-06T00:00:00Z'), now), 'D0_30');
  assert.equal(aging(new Date('2026-09-20T00:00:00Z'), now), 'D61_90');
  assert.equal(aging(new Date('2026-06-01T00:00:00Z'), now), 'D90_PLUS');
});
