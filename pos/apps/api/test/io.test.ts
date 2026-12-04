import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCT_HEADERS, parseCustomers, parseProducts, parseStock, toInt } from '../src/io/io-rules';

const H = [...PRODUCT_HEADERS];
test('angka dari sel Excel', () => {
  assert.equal(toInt(14000), 14000);
  assert.equal(toInt('Rp 14.000'), 14000);
  assert.equal(toInt(''), 0);
  assert.equal(toInt(12.5), null);
  assert.equal(toInt('abc'), null);
  assert.equal(toInt(-1), null);
});
test('produk multi satuan dikelompokkan per kode, harga rekan default', () => {
  const r = parseProducts([H,
    ['B001', 'Beras 5Kg', '10101', 'Kg', '', 'Kg', 1, 12000, 14000, 13500, '', 25, 13200],
    ['B001', 'Beras 5Kg', '10101', 'Kg', '', 'Karung', 25, 300000, 345000, 335000, 309000, 0, 0]]);
  assert.equal(r.errors.length, 0);
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0]!.units.length, 2);
  assert.equal(r.items[0]!.units[0]!.priceRekan, 12400);
});
test('validasi produk: sub kategori, satuan dasar, rekan < modal, konsistensi', () => {
  const e = (rows: unknown[][]) => parseProducts([H, ...rows]).errors.map((x) => x.message).join('|');
  assert.match(e([['A', 'X', '123', 'Pcs', '', 'Pcs', 1, 1, 1, 1, 1, 0, 0]]), /5 digit/);
  assert.match(e([['A', 'X', '10101', 'Pcs', '', 'Pcs', 2, 1, 1, 1, 1, 0, 0]]), /Satuan dasar harus berisi 1/);
  assert.match(e([['A', 'X', '10101', 'Pcs', '', 'Pcs', 1, 1000, 1500, 1400, 900, 0, 0]]), /di bawah modal/);
  assert.match(e([['A', 'X', '10101', 'Pcs', '', 'Pcs', 1, 1, 1, 1, 1, 0, 0], ['A', 'Y', '10101', 'Pcs', '', 'Dus', 12, 1, 1, 1, 1, 0, 0]]), /tidak konsisten/);
  assert.match(e([['A', 'X', '10101', 'Pcs', '', 'Dus', 12, 1, 1, 1, 1, 0, 0]]), /satuan dasar/);
});
test('stok & konsumen', () => {
  assert.deepEqual(parseStock([['Kode', 'Nama', 'Stok'], ['B1', 'x', 10], ['B1', 'x', 5], ['B2', 'y', 'abc']]).errors.map((x) => x.row), [3, 4]);
  const c = parseCustomers([['Nama', 'HP', 'Kat', 'Limit', 'Tempo'], ['Budi', '0812-3456-7890', 'warung', '1.000.000', 14], ['Ani', '', 'vip', 0, 0]]);
  assert.equal(c.items[0]!.phone, '081234567890');
  assert.equal(c.items[0]!.category, 'WARUNG');
  assert.equal(c.errors.length, 1);
});
