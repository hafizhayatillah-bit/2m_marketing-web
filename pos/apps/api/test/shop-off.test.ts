import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NotFoundException } from '@nestjs/common';
import { DEFAULT_SETTINGS } from '../src/common/default-settings';
import { shopEnabled } from '../src/commerce/store-rules';
import { CommerceService } from '../src/commerce/commerce.service';
import { KioskController, KioskStaffController, PaymentsController, ShopController } from '../src/commerce/commerce.module';
import { ShopOpenGuard } from '../src/commerce/shop-guard';

/** Daftar penjaga (`@UseGuards`) yang terpasang di satu controller. */
const guardsOf = (c: Function): unknown[] => Reflect.getMetadata('__guards__', c) ?? [];

/** CommerceService dengan tabel Setting tiruan; hanya `shop_enabled` yang dibaca `shopOpen()`. */
const serviceWith = (row: { value: unknown } | null) => new CommerceService({ setting: { findUnique: async () => row } } as never, {} as never, {} as never);

test('toko online bawaan: nilai seed shop_enabled = false', () => {
  const s = DEFAULT_SETTINGS.find((x) => x.key === 'shop_enabled');
  assert.ok(s);
  assert.equal(s.value, false);
  assert.equal(s.type, 'boolean');
});

test('shopEnabled: hanya boolean true persis yang membuka toko', () => {
  assert.equal(shopEnabled(true), true);
  for (const v of [false, undefined, null, 'true', 1, 0, {}, []]) assert.equal(shopEnabled(v), false, String(JSON.stringify(v)));
});

test('shopOpen: tutup bila setelan mati, belum ada, atau bukan boolean', async () => {
  assert.equal(await serviceWith({ value: false }).shopOpen(), false);
  assert.equal(await serviceWith(null).shopOpen(), false);
  assert.equal(await serviceWith({ value: 'true' }).shopOpen(), false);
  assert.equal(await serviceWith({ value: true }).shopOpen(), true);
});

test('guard toko: 404 saat mati, lolos saat dinyalakan lagi', async () => {
  const mati = new ShopOpenGuard(serviceWith({ value: false }));
  await assert.rejects(() => mati.canActivate(), (e) => e instanceof NotFoundException && e.getStatus() === 404);
  const hidup = new ShopOpenGuard(serviceWith({ value: true }));
  assert.equal(await hidup.canActivate(), true);
});

test('guard hanya di /shop: kiosk, panel staf, dan webhook pembayaran tidak tertutup', () => {
  assert.deepEqual(guardsOf(ShopController), [ShopOpenGuard]);
  for (const c of [KioskController, KioskStaffController, PaymentsController]) assert.deepEqual(guardsOf(c), [], c.name);
  // semua endpoint toko (katalog, pesanan, pelacakan, setelan, terdekat) berada di bawah controller yang dijaga
  const rute = Object.getOwnPropertyNames(ShopController.prototype).filter((n) => n !== 'constructor');
  assert.deepEqual(rute.sort(), ['catalog', 'nearest', 'order', 'settings', 'track']);
});

test('pembeli online ditolak di createOrder walau guard terlewati (toko tutup)', async () => {
  const prisma = {
    order: { findUnique: async () => null },
    setting: { findMany: async () => [{ key: 'shop_enabled', value: false }] },
  };
  const svc = new CommerceService(prisma as never, {} as never, {} as never);
  await assert.rejects(() => svc.createOrder({ channel: 'ONLINE', branchId: 'b', clientKey: 'k', lines: [{ productId: 'p', unitName: 'pcs', qty: 1 }], customerName: 'A', customerPhone: '081234567890' }), /Toko online sedang tutup/);
});
