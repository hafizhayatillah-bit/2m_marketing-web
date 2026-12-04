import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lunas, perluCetak, strukData, strukKey } from '../../web/src/lib/kiosk-struk-rules';

test('struk kiosk: cetak hanya sekali, saat lunas, aktif, dan online', () => {
  const dibayar = { status: 'DIBAYAR' };
  assert.equal(perluCetak(dibayar, true, false, false), true);
  assert.equal(perluCetak({ status: 'SELESAI' }, true, false, false), true);
  assert.equal(perluCetak(dibayar, true, false, true), false, 'sudah dicetak');
  assert.equal(perluCetak(dibayar, false, false, false), false, 'cetak struk mati');
  assert.equal(perluCetak(dibayar, true, true, false), false, 'offline');
  assert.equal(perluCetak({ status: 'MENUNGGU_BAYAR' }, true, false, false), false);
  assert.equal(perluCetak({ status: 'KEDALUWARSA' }, true, false, false), false);
  assert.equal(perluCetak(null, true, false, false), false);
  assert.equal(lunas('BATAL'), false);
  assert.equal(strukKey('K26120412345'), 'kiosk-struk:K26120412345');
});

test('struk kiosk: isi baris, subtotal, pembulatan, waktu bayar', () => {
  const d = strukData({
    number: 'K1', status: 'DIBAYAR', total: 25_100, subtotal: 25_050, deliveryFee: 0, createdAt: '2026-12-04T03:00:00.000Z',
    items: [{ name: 'Beras 5 kg', unitName: 'Karung', qty: 1, unitPrice: 20_050 }, { name: 'Gula 1 kg', unitName: 'Pcs', qty: 2, unitPrice: 2_500 }],
    payment: { provider: 'manual', paidAt: '2026-12-04T03:05:00.000Z' },
  });
  assert.equal(d.baris.length, 2);
  assert.deepEqual(d.baris[1], { name: 'Gula 1 kg', ket: '2 Pcs x 2.500', jumlah: 5_000 });
  assert.equal(d.subtotal, 25_050);
  assert.equal(d.pembulatan, 50);
  assert.equal(d.total, 25_100);
  assert.equal(d.metode, 'QRIS');
  assert.equal(d.waktu, '2026-12-04T03:05:00.000Z');
  // tanpa paidAt → waktu pesanan; tanpa nama → "Barang"
  const e = strukData({ number: 'K2', status: 'SELESAI', total: 1000, items: [{ qty: 1, unitPrice: 1000 }], createdAt: '2026-12-04T01:00:00.000Z', payment: null });
  assert.equal(e.waktu, '2026-12-04T01:00:00.000Z');
  assert.equal(e.baris[0]!.name, 'Barang');
  assert.equal(e.subtotal, 1000);
  assert.equal(e.pembulatan, 0);
});
