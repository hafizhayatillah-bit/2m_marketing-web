import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byDay, changePct, lowMargin, saleBucket, summarize, type SaleLite } from '../src/reports/profit-rules';

const mk = (tier: SaleLite['tier'], price: number, cost: number, qty = 1, extra: Partial<SaleLite> = {}, returned = 0): SaleLite => ({
  tier, createdAt: new Date('2026-11-26T03:00:00Z'), discount: 0, status: 'SELESAI', lines: [{ qty, unitPrice: price, unitCost: cost, returnedQty: returned }], ...extra,
});

test('laba kotor satu transaksi', () => assert.deepEqual(saleBucket(mk('KONSUMEN', 14000, 12000, 2)), { trx: 1, omzet: 28000, hpp: 24000, labaKotor: 4000 }));
test('diskon, retur, dan void', () => {
  assert.equal(saleBucket(mk('KONSUMEN', 14000, 12000, 2, { discount: 1000 })).labaKotor, 3000);
  assert.equal(saleBucket(mk('KONSUMEN', 14000, 12000, 2, {}, 1)).omzet, 14000);
  assert.deepEqual(saleBucket(mk('KONSUMEN', 14000, 12000, 2, { status: 'VOID' })), { trx: 0, omzet: 0, hpp: 0, labaKotor: 0 });
});
test('dipisah konsumen vs rekan; bersih = kotor - pengeluaran + URM', () => {
  const s = summarize([mk('KONSUMEN', 14000, 12000, 2), mk('WARUNG', 13500, 12000), mk('REKAN', 12400, 12000, 10)], 1000, 500);
  assert.equal(s.konsumen.labaKotor, 4000 + 1500);
  assert.equal(s.rekan.labaKotor, 4000);
  assert.equal(s.total.labaKotor, 9500);
  assert.equal(s.labaBersih, 9500 - 1000 + 500);
  assert.equal(s.marginPct, Math.round((9500 / (28000 + 13500 + 124000)) * 1000) / 10);
});
test('per hari memakai tanggal WIB', () => {
  const r = byDay([mk('KONSUMEN', 100, 50, 1, { createdAt: new Date('2026-11-25T18:00:00Z') })]);
  assert.equal(r[0]!.date, '2026-11-26');
});
test('persen perubahan & laba rendah', () => {
  assert.equal(changePct(120, 100), 20);
  assert.equal(changePct(5, 0), null);
  assert.deepEqual(lowMargin([{ name: 'A', omzet: 100, laba: 5 }, { name: 'B', omzet: 100, laba: 30 }], 10).map((r) => r.name), ['A']);
});
