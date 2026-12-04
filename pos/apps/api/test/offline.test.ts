import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backoffMs, dueForSync, filterCatalog, offlineAllowed, offlineNo } from '../../web/src/lib/offline-rules';

test('nomor sementara & jeda sinkron', () => {
  assert.equal(offlineNo('K1', 12), 'OFL-K1-0012');
  assert.deepEqual([0, 1, 2, 3].map(backoffMs), [5000, 10000, 20000, 40000]);
  assert.equal(backoffMs(20), 300000);
});
test('antrean yang jatuh tempo', () => {
  const q = [{ clientUuid: 'a', offlineNo: 'x', attempts: 0, nextTryAt: 100 }, { clientUuid: 'b', offlineNo: 'y', attempts: 2, nextTryAt: 900 }];
  assert.deepEqual(dueForSync(q, 500).map((x) => x.clientUuid), ['a']);
});
test('pencarian katalog lokal & hanya tunai', () => {
  const items = [{ name: 'Beras Premium', code: '10101KG0001', barcode: '8991' }, { name: 'Minyak', code: '10102PCS001', barcode: null }];
  assert.equal(filterCatalog(items, 'beras').length, 1);
  assert.equal(filterCatalog(items, '8991').length, 1);
  assert.equal(filterCatalog(items, '').length, 2);
  assert.equal(offlineAllowed('TUNAI'), true);
  assert.equal(offlineAllowed('QRIS'), false);
});
