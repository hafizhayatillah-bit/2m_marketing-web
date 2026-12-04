import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KioskController } from '../src/commerce/commerce.module';
import { IS_PUBLIC } from '../src/common/decorators';
import { dianggapOffline, jedaKatalog, PING_MS, potongKeranjang } from '../../web/src/lib/kiosk-offline-rules';

const unit = (unitName: string, price: number, available: number) => ({ unitName, price, available });
const line = (productId: string, name: string, u: ReturnType<typeof unit>, qty: number) => ({ productId, name, unit: u, qty });

test('jeda katalog berkala & ping', () => {
  assert.equal(jedaKatalog(false, false), 60_000);
  assert.equal(jedaKatalog(true, false), 15_000);
  assert.equal(jedaKatalog(true, true), 10_000);
  assert.equal(jedaKatalog(false, true), 10_000);
  // ping harus lebih sering dari ambang Online di Perangkat Kiosk (120 detik)
  assert.ok(PING_MS * 2 <= 120_000);
});

test('offline = jaringan putus atau server 5xx, bukan penolakan 4xx', () => {
  assert.equal(dianggapOffline(0), true);
  assert.equal(dianggapOffline(502), true);
  assert.equal(dianggapOffline(503), true);
  assert.equal(dianggapOffline(400), false);
  assert.equal(dianggapOffline(401), false);
  assert.equal(dianggapOffline(undefined), false);
});

test('keranjang: tidak berubah → array yang sama, tanpa pesan', () => {
  const cart = [line('a', 'Beras', unit('KG', 15000, 10), 2)];
  const r = potongKeranjang(cart, [{ id: 'a', units: [unit('KG', 15000, 10)] }]);
  assert.equal(r.cart, cart);
  assert.equal(r.pesan, '');
  assert.equal(potongKeranjang([], []).cart.length, 0);
});

test('keranjang: jumlah dipotong saat stok turun, dihapus saat habis', () => {
  const cart = [line('a', 'Beras', unit('KG', 15000, 10), 5), line('b', 'Minyak', unit('PCS', 20000, 3), 1), line('c', 'Gula', unit('KG', 17000, 4), 1)];
  const r = potongKeranjang(cart, [
    { id: 'a', units: [unit('KG', 15000, 3)] },
    { id: 'b', units: [unit('PCS', 20000, 0)] },
    // c tidak ada lagi di katalog (tidak dijual di kiosk)
  ]);
  assert.deepEqual(r.cart.map((l) => [l.productId, l.qty, l.unit.available]), [['a', 3, 3]]);
  assert.match(r.pesan, /Beras tinggal 3/);
  assert.match(r.pesan, /Minyak habis/);
  assert.match(r.pesan, /Gula habis/);
});

test('keranjang: harga baru ikut terpakai tanpa pesan stok', () => {
  const cart = [line('a', 'Beras', unit('KG', 15000, 10), 2)];
  const r = potongKeranjang(cart, [{ id: 'a', units: [unit('KG', 16000, 10)] }]);
  assert.notEqual(r.cart, cart);
  assert.equal(r.cart[0]!.unit.price, 16000);
  assert.equal(r.cart[0]!.qty, 2);
  assert.equal(r.pesan, '');
});

test('POST /kiosk/ping publik (token kiosk) dan memperbarui lastSeenAt', async () => {
  assert.equal(Reflect.getMetadata(IS_PUBLIC, KioskController), true);
  assert.equal(typeof KioskController.prototype.ping, 'function');
  const { CommerceService } = await import('../src/commerce/commerce.service');
  const { hashCode } = await import('../src/commerce/commerce-rules');
  const updates: unknown[] = [];
  let lastSeenAt = new Date(Date.now() - 90_000); // kiosk diam 90 detik
  const prisma = {
    kioskDevice: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) => (where.tokenHash === hashCode('tok') ? { id: 'd1', branchId: 'jb', isActive: true, lastSeenAt } : null),
      update: async (a: { data: { lastSeenAt: Date } }) => { updates.push(a); lastSeenAt = a.data.lastSeenAt; return a; },
    },
  };
  const svc = new CommerceService(prisma as never, {} as never, {} as never);
  assert.deepEqual(await svc.kioskPing('tok'), { ok: true });
  assert.equal(updates.length, 1);
  assert.ok(Date.now() - lastSeenAt.getTime() < 5_000);
  await assert.rejects(svc.kioskPing('salah'), /tidak dikenali/);
  await assert.rejects(svc.kioskPing(undefined), /belum dipasangkan/);
});

test('sw.js: /api kiosk tidak di-cache, cache kiosk terpisah dari kasir dan tidak dihapus kasir', () => {
  const sw = readFileSync(join(__dirname, '../../web/public/sw.js'), 'utf8');
  assert.match(sw, /const VERSION = 'kasir-v1'/);
  assert.match(sw, /const KIOSK = 'kiosk-v1'/);
  assert.match(sw, /k !== VERSION && k !== KIOSK/);
  // hanya pola API kasir yang di-cache; tidak ada pola /api/kiosk
  const api = /const API_CACHE = \[(.*)\];/.exec(sw)?.[1] ?? '';
  assert.doesNotMatch(api, /kiosk/);
});
