import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException } from '@nestjs/common';
import { canChangeSwalayan, DEFAULT_STORE, paperMmOf, storeFor, swalayanChanges } from '../src/commerce/store-rules';
import { CommerceAdminController, KioskController } from '../src/commerce/commerce.module';
import { IS_PUBLIC, ROLES_KEY } from '../src/common/decorators';
import type { SessionUser } from '../src/auth/session-user';

const JB = 'jatibening-baru', PUSAT = 'pusat';

test('kiosk swalayan: bawaan false', () => {
  assert.equal(DEFAULT_STORE.swalayan, false);
  assert.equal(storeFor(undefined, JB).swalayan, false);
  assert.equal(storeFor({ branches: {} }, JB).swalayan, false);
  // setelan lama (sebelum ada field swalayan) tetap false, field lain tidak hilang
  const lama = storeFor({ branches: { [JB]: { kiosk: false, jam: '08.00–20.00' } } }, JB);
  assert.equal(lama.swalayan, false);
  assert.equal(lama.kiosk, false);
  assert.equal(lama.jam, '08.00–20.00');
  // hanya true persis yang dianggap nyala
  assert.equal(storeFor({ branches: { [JB]: { swalayan: 'true' } } }, JB).swalayan, false);
});

test('kiosk swalayan: tersimpan per cabang', () => {
  const store = { branches: { [JB]: { ...DEFAULT_STORE, swalayan: true } } };
  assert.equal(storeFor(store, JB).swalayan, true);
  assert.equal(storeFor(store, PUSAT).swalayan, false);
  assert.equal(storeFor(store).swalayan, false);
});

test('perubahan swalayan terdeteksi per cabang', () => {
  const prev = { branches: { [PUSAT]: { kiosk: true } } };
  const next = { branches: { [PUSAT]: { kiosk: false }, [JB]: { swalayan: true } } };
  assert.deepEqual(swalayanChanges(prev, next), [{ branchId: JB, from: false, to: true }]);
  assert.deepEqual(swalayanChanges(next, prev), [{ branchId: JB, from: true, to: false }]);
  // ubah setelan lain tanpa menyentuh swalayan = tidak ada perubahan
  assert.deepEqual(swalayanChanges(next, { branches: { [PUSAT]: { kiosk: true }, [JB]: { swalayan: true, jam: 'x' } } }), []);
});

test('hanya Superadmin yang boleh mengubah swalayan', () => {
  assert.equal(canChangeSwalayan('SUPERADMIN'), true);
  assert.equal(canChangeSwalayan('KEPALA_CABANG'), false);
  assert.equal(canChangeSwalayan('KASIR'), false);
});

const stubPrisma = (saved: unknown) => {
  const audit: unknown[] = [], upserts: unknown[] = [];
  const prisma = {
    setting: {
      findUnique: async () => ({ value: saved }),
      findMany: async () => [],
      upsert: async (a: unknown) => { upserts.push(a); return a; },
    },
    auditLog: { create: async (a: unknown) => { audit.push(a); return a; } },
  };
  return { prisma, audit, upserts };
};
const user = (role: SessionUser['role']) => ({ id: `u-${role}`, role, allBranches: role === 'SUPERADMIN', branchIds: [JB], isActive: true }) as unknown as SessionUser;

test('Kepala Cabang ditolak di server: rute Superadmin saja, dan service menolak perubahan swalayan', async () => {
  const roles = Reflect.getMetadata(ROLES_KEY, CommerceAdminController.prototype.storeSave) as string[];
  assert.deepEqual(roles, ['SUPERADMIN']);
  // lapis kedua: walau rute suatu saat dibuka, perubahan swalayan dari non-Superadmin tetap ditolak
  const { prisma, upserts } = stubPrisma({ branches: {} });
  const ctl = new CommerceAdminController({} as never, prisma as never, {} as never);
  await assert.rejects(ctl.storeSave(user('KEPALA_CABANG'), { store: { branches: { [JB]: { swalayan: true } } } }), ForbiddenException);
  assert.equal(upserts.length, 0);
});

test('Superadmin menyalakan swalayan: tersimpan dan tercatat di audit log', async () => {
  const { prisma, audit, upserts } = stubPrisma({ branches: {} });
  const ctl = new CommerceAdminController({} as never, prisma as never, {} as never);
  await ctl.storeSave(user('SUPERADMIN'), { store: { branches: { [JB]: { swalayan: true } } } });
  assert.equal(upserts.length, 1);
  assert.deepEqual(audit, [{ data: { action: 'kiosk.swalayan', userId: 'u-SUPERADMIN', branchId: JB, entity: 'Branch', entityId: JB, data: { from: false, to: true } } }]);
});

test('GET /kiosk/config publik (pakai token kiosk), bukan sesi staf', () => {
  assert.equal(Reflect.getMetadata(IS_PUBLIC, KioskController), true);
  assert.equal(typeof KioskController.prototype.config, 'function');
});

test('kiosk Jatibening Baru menerima swalayan true, kiosk cabang lain false', async () => {
  const { CommerceService } = await import('../src/commerce/commerce.service');
  const { hashCode } = await import('../src/commerce/commerce-rules');
  const devices = { [hashCode('tok-jb')]: JB, [hashCode('tok-pusat')]: PUSAT } as Record<string, string>;
  // JB: cetak struk belum pernah diatur → ikut swalayan (true). Pusat: setelan lengkap lama.
  const { cetakStrukKiosk: _c, ...lama } = DEFAULT_STORE;
  const shopStore = { branches: { [JB]: { ...lama, swalayan: true }, [PUSAT]: { ...lama } } };
  const prisma = {
    kioskDevice: { findUnique: async ({ where }: { where: { tokenHash: string } }) => (devices[where.tokenHash] ? { id: `d-${devices[where.tokenHash]}`, branchId: devices[where.tokenHash], isActive: true, lastSeenAt: new Date(), paperMm: devices[where.tokenHash] === JB ? 80 : 58 } : null) },
    branch: { findUniqueOrThrow: async ({ where }: { where: { id: string } }) => ({ name: where.id === JB ? '2M Sembako - Jatibening Baru' : '2M Sembako - Pusat', address: where.id === JB ? 'Jl. Contoh 1' : null, phone: null }) },
    setting: {
      findMany: async () => [{ key: 'shop_store', value: shopStore }],
      findUnique: async () => ({ value: '2M Sembako' }),
    },
  };
  const svc = new CommerceService(prisma as never, {} as never, {} as never);
  assert.deepEqual(await svc.kioskConfig('tok-jb'), { swalayan: true, branchName: '2M Sembako - Jatibening Baru', storeName: '2M Sembako', cetakStruk: true, paperMm: 80, idleDetik: 90, branchAddress: 'Jl. Contoh 1', branchPhone: '' });
  assert.deepEqual(await svc.kioskConfig('tok-pusat'), { swalayan: false, branchName: '2M Sembako - Pusat', storeName: '2M Sembako', cetakStruk: false, paperMm: 58, idleDetik: 90, branchAddress: '', branchPhone: '' });
  await assert.rejects(svc.kioskConfig('salah'), /tidak dikenali/);
  await assert.rejects(svc.kioskConfig(undefined), /belum dipasangkan/);
});

// ---------- WP-07: cetak struk otomatis + lebar kertas ----------

test('cetak struk kiosk: bawaan ikut swalayan', () => {
  assert.equal(storeFor(undefined, JB).cetakStrukKiosk, false);
  assert.equal(storeFor({ branches: { [JB]: { swalayan: true } } }, JB).cetakStrukKiosk, true);
  assert.equal(storeFor({ branches: { [PUSAT]: { kiosk: true } } }, PUSAT).cetakStrukKiosk, false);
});

test('cetak struk kiosk: bisa diatur per cabang, lepas dari swalayan', () => {
  // cabang non-swalayan menyalakan cetak struk
  assert.equal(storeFor({ branches: { [PUSAT]: { swalayan: false, cetakStrukKiosk: true } } }, PUSAT).cetakStrukKiosk, true);
  // swalayan tapi cetak dimatikan
  assert.equal(storeFor({ branches: { [JB]: { swalayan: true, cetakStrukKiosk: false } } }, JB).cetakStrukKiosk, false);
  // nilai bukan boolean = belum diatur → ikut swalayan
  assert.equal(storeFor({ branches: { [JB]: { swalayan: true, cetakStrukKiosk: 'tidak' } } }, JB).cetakStrukKiosk, true);
});

test('lebar kertas struk: hanya 58 atau 80, bawaan 58', () => {
  assert.equal(paperMmOf(80), 80);
  assert.equal(paperMmOf('80'), 80);
  assert.equal(paperMmOf(58), 58);
  assert.equal(paperMmOf(undefined), 58);
  assert.equal(paperMmOf(100), 58);
  assert.equal(paperMmOf('abc'), 58);
});
