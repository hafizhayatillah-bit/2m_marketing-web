import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoProductCode, defaultRekanPrice, nextSeq, roundUp100, unitPriceFor, type UnitPrice } from '../src/master/pricing';

const u: UnitPrice = { costPrice: 10000, priceRetail: 12500, priceWarung: 12000, priceRekan: 0, grosirMinQty: 10, priceGrosir: 11500 };

test('pembulatan ke atas Rp100', () => {
  assert.equal(roundUp100(10001), 10100);
  assert.equal(roundUp100(10100), 10100);
});
test('harga rekan bawaan modal+3%', () => {
  assert.equal(defaultRekanPrice(10000), 10300);
  assert.equal(defaultRekanPrice(9990), 10300);
});
test('retail, warung, grosir', () => {
  assert.equal(unitPriceFor({ unit: u, tier: 'RETAIL', qty: 1 }), 12500);
  assert.equal(unitPriceFor({ unit: u, tier: 'WARUNG', qty: 1 }), 12000);
  assert.equal(unitPriceFor({ unit: u, tier: 'RETAIL', qty: 10 }), 11500);
});
test('rekan tanpa grosir, override tidak boleh di bawah modal', () => {
  assert.equal(unitPriceFor({ unit: u, tier: 'REKAN', qty: 50 }), 10300);
  assert.equal(unitPriceFor({ unit: u, tier: 'REKAN', qty: 1, override: 10500 }), 10500);
  assert.throws(() => unitPriceFor({ unit: u, tier: 'REKAN', qty: 1, override: 9000 }));
});
test('kode otomatis & urutan', () => {
  assert.equal(autoProductCode('10101', 'pcs', 7), '10101PCS007');
  assert.throws(() => autoProductCode('101', 'PCS', 1));
  assert.equal(nextSeq(['10101PCS001', '10101PCS009', '10102PCS050'], '10101PCS'), 10);
  assert.equal(nextSeq([], '10101PCS'), 1);
});
