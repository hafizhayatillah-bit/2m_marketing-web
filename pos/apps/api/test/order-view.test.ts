import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommerceService } from '../src/commerce/commerce.service';

/** Pesanan kiosk seperti yang disimpan `createOrder()`: `items` ikut menyimpan `unitCost` (harga modal). */
const row = {
  id: 'o1', number: 'K26120412345', status: 'MENUNGGU_BAYAR', channel: 'KIOSK', total: 28000, subtotal: 28000, deliveryFee: 0, fulfilment: 'AMBIL',
  items: [{ productId: 'p1', unitName: 'pcs', conversion: 1, qty: 2, unitPrice: 14000, unitCost: 11500 }],
  expiresAt: new Date(), createdAt: new Date(), note: null, paymentRef: null,
};

const prisma = {
  order: { findUniqueOrThrow: async () => row },
  payment: { findUnique: async () => null, findMany: async () => [] },
  product: { findMany: async () => [{ id: 'p1', name: 'Gula 1kg' }] },
};
const svc = new CommerceService(prisma as never, {} as never, {} as never);

test('view(): harga modal tidak dikirim ke kiosk / pelacakan publik', async () => {
  const v = await svc.view('o1');
  assert.deepEqual(v.items, [{ productId: 'p1', unitName: 'pcs', conversion: 1, qty: 2, unitPrice: 14000, name: 'Gula 1kg' }]);
  assert.ok(!JSON.stringify(v).includes('unitCost'));
  assert.ok(!JSON.stringify(v).includes('11500'));
});

test('viewMany(): panel staf kiosk juga tanpa harga modal', async () => {
  const [v] = await svc.viewMany([row as never]);
  assert.equal(v.id, 'o1');
  assert.ok(!JSON.stringify(v).includes('unitCost'));
});
