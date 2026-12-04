import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IS_PUBLIC } from '../src/common/decorators';
import { PUBLIC_PRODUCT_SELECT, PublicProductsController, PublicProductsService, toPublicProduct } from '../src/public/public-products.module';

/** Prisma tiruan yang sengaja mengembalikan kolom internal juga (harga, modal, stok), seolah `select` diabaikan. */
function prismaTiruan() {
  const panggilan: { where?: unknown; select?: Record<string, unknown> }[] = [];
  const baris = [
    {
      id: 'p2', code: '1010100002', name: 'Minyak Goreng 1L', description: '  Minyak sawit  ', imageUrl: 'data:image/jpeg;base64,AAAA', isActive: true,
      barcode: '899', units: [{ unitName: 'pcs', costPrice: 15000, priceRetail: 18000 }], branchPrices: [{ priceRetail: 17500 }], stock: 12,
      subCategory: { name: 'Minyak', category: { name: 'Sembako' } }, updatedAt: new Date(2),
    },
    {
      id: 'p1', code: '2020100001', name: 'Air Mineral 600ml', description: null, imageUrl: null, isActive: true,
      units: [{ unitName: 'botol', costPrice: 2000, priceRetail: 3500 }],
      subCategory: { name: 'Air', category: { name: 'Minuman & Susu' } }, updatedAt: new Date(1),
    },
  ];
  const prisma = {
    product: {
      findMany: async (args: { where?: unknown; select?: Record<string, unknown> }) => {
        panggilan.push(args);
        if (args.select && 'updatedAt' in args.select) return baris.filter((b) => b.imageUrl).map((b) => ({ id: b.id, updatedAt: b.updatedAt }));
        return baris;
      },
    },
  };
  return { prisma, panggilan };
}

test('produk publik: hanya code, name, description, image_url, category (tanpa modal, harga, stok)', async () => {
  const { prisma, panggilan } = prismaTiruan();
  const hasil = await new PublicProductsService(prisma as never).list();
  for (const p of hasil) assert.deepEqual(Object.keys(p).sort(), ['category', 'code', 'description', 'image_url', 'name']);
  const json = JSON.stringify(hasil);
  for (const bocor of ['costPrice', 'priceRetail', 'units', 'stock', 'barcode', 'branchPrices', 'data:image', '"id"']) assert.ok(!json.includes(bocor), `bocor: ${bocor}`);
  // query utama: hanya produk aktif, kolom dipilih eksplisit (tanpa units/harga)
  assert.deepEqual(panggilan[0]!.where, { isActive: true });
  assert.deepEqual(Object.keys(panggilan[0]!.select!).sort(), ['code', 'description', 'id', 'name', 'subCategory']);
  assert.equal(PUBLIC_PRODUCT_SELECT.subCategory.select.category.select.name, true);
});

test('produk publik: kategori induk, deskripsi dirapikan, foto lewat /api/img, urut kategori lalu nama', async () => {
  const { prisma } = prismaTiruan();
  const hasil = await new PublicProductsService(prisma as never).list();
  assert.deepEqual(hasil, [
    { code: '2020100001', name: 'Air Mineral 600ml', description: null, image_url: null, category: 'Minuman & Susu' },
    { code: '1010100002', name: 'Minyak Goreng 1L', description: 'Minyak sawit', image_url: '/api/img/product/p2?v=2', category: 'Sembako' },
  ]);
});

test('toPublicProduct: kategori cadangan sub kategori, lalu "Lainnya"', () => {
  const dasar = { id: 'x', code: 'K1', name: 'Barang', description: '' };
  assert.equal(toPublicProduct({ ...dasar, subCategory: { name: 'Sub', category: null } }, null).category, 'Sub');
  assert.equal(toPublicProduct({ ...dasar, subCategory: null }, null).category, 'Lainnya');
  assert.equal(toPublicProduct(dasar, null).description, null);
});

test('endpoint publik: @Public, tidak di bawah /shop (tidak ikut shop_enabled), ada batas laju dan cache 5 menit', () => {
  assert.equal(Reflect.getMetadata(IS_PUBLIC, PublicProductsController), true);
  assert.equal(Reflect.getMetadata('path', PublicProductsController), 'public');
  assert.deepEqual(Reflect.getMetadata('__guards__', PublicProductsController) ?? [], []);
  const h = PublicProductsController.prototype.products;
  assert.equal(Reflect.getMetadata('path', h), 'products');
  const headers = Reflect.getMetadata('__headers__', h) as { name: string; value: string }[];
  assert.deepEqual(headers, [{ name: 'Cache-Control', value: 'public, max-age=300' }]);
  assert.equal(Reflect.getMetadata('THROTTLER:LIMITdefault', h), 60);
  assert.equal(Reflect.getMetadata('THROTTLER:TTLdefault', h), 60_000);
});
