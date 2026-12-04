import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canCount, canTransfer, opnameDiff, receiveCheck } from '../src/stock/flow-rules';

test('alur transfer', () => {
  assert.equal(canTransfer('DIAJUKAN', 'DISETUJUI'), true);
  assert.equal(canTransfer('DIAJUKAN', 'DIKIRIM'), false);
  assert.equal(canTransfer('DIKIRIM', 'DIBATALKAN'), false);
  assert.equal(canTransfer('DIKIRIM', 'DITERIMA'), true);
});
test('penerimaan transfer & susut', () => {
  assert.deepEqual(receiveCheck(10, 8), { ok: true, shortage: 2 });
  assert.equal(receiveCheck(10, 11).ok, false);
  assert.equal(receiveCheck(10, -1).ok, false);
});
test('alur opname & selisih', () => {
  assert.equal(canCount('DRAFT', 'DIKIRIM'), true);
  assert.equal(canCount('DRAFT', 'FINAL'), false);
  assert.equal(canCount('FINAL', 'DRAFT'), false);
  assert.deepEqual(opnameDiff(new Map([['a', 10]]), [{ productId: 'a', counted: 7 }, { productId: 'b', counted: 3 }]).map((x) => x.delta), [-3, 3]);
});
