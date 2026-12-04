import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessGuard } from '../src/auth/guards';
import { ReportsController } from '../src/reports/reports.module';
import { StockController } from '../src/stock/stock.module';
import { FlowController } from '../src/stock/flow.module';
import { CommerceAdminController } from '../src/commerce/commerce.module';
import type { SessionUser } from '../src/auth/session-user';
import { DEFAULT_ACTION_PERMISSIONS } from '../src/common/default-permissions';

/**
 * WP-12: di produksi Kasir (menu Laporan/Stok disembunyikan) masih bisa memanggil API laporan laba dan daftar stok
 * (berisi modal) cabangnya sendiri. Guard global yang sungguhan dijalankan per rute untuk tiap peran.
 */
// Izin aksi memakai bawaan seed (mis. `transactions.sell` untuk Kasir + Kepala Cabang).
const rule = (key: string) => { const d = DEFAULT_ACTION_PERMISSIONS.find((p) => p.key === key); return d ? { ...d, isActive: true } : null; };
const guard = new AccessGuard(new Reflector(), { actionPermission: { findUnique: async ({ where }: { where: { key: string } }) => rule(where.key) } } as never);
const user = (role: SessionUser['role']) => ({ id: `u-${role}`, role, allBranches: role === 'SUPERADMIN', branchIds: ['pusat'], isActive: true }) as unknown as SessionUser;
const ctx = (cls: object, handler: unknown, u: SessionUser) => ({
  getHandler: () => handler, getClass: () => cls,
  switchToHttp: () => ({ getRequest: () => ({ user: u }) }),
}) as unknown as ExecutionContext;
const allowed = async (cls: object, handler: unknown, role: SessionUser['role']) => {
  try { return await guard.canActivate(ctx(cls, handler, user(role))); } catch (e) { if (e instanceof ForbiddenException) return false; throw e; }
};

const R = ReportsController.prototype, S = StockController.prototype;
const views: [string, object, unknown][] = [
  ['reports/profit', ReportsController, R.profit], ['reports/lines', ReportsController, R.lines], ['reports/points', ReportsController, R.points],
  ['reports/dashboard', ReportsController, R.dashboard], ['reports/expenses', ReportsController, R.expenses], ['reports/urm', ReportsController, R.urm],
  ['stock', StockController, S.list], ['stock/history', StockController, S.history], ['stock/reservations', StockController, S.reservations],
  ['stock/at', StockController, S.stockAt], ['stock/snapshots', StockController, S.snapOne], ['stock/snapshots/dates', StockController, S.snapDates],
  ['stock/avg-daily', StockController, S.avgDaily],
];

test('Kasir ditolak di rute laporan dan baca stok; Superadmin + Kepala Cabang tetap bisa', async () => {
  for (const [name, cls, h] of views) {
    assert.equal(await allowed(cls, h, 'KASIR'), false, `${name}: Kasir harus ditolak`);
    assert.equal(await allowed(cls, h, 'KEPALA_CABANG'), true, `${name}: Kepala Cabang harus boleh`);
    assert.equal(await allowed(cls, h, 'SUPERADMIN'), true, `${name}: Superadmin harus boleh`);
  }
});

test('Kasir tetap bisa mengunci stok saat berjualan (reserve/commit/release)', async () => {
  for (const h of [S.reserve, S.commit, S.release]) assert.equal(await allowed(StockController, h, 'KASIR'), true);
});

test('Perangkat kiosk khusus Superadmin (sama dengan menu); pesanan kiosk tetap untuk Kepala Cabang', async () => {
  const C = CommerceAdminController.prototype;
  for (const h of [C.devices, C.addDevice, C.code, C.active, C.delDevice, C.renDevice]) {
    assert.equal(await allowed(CommerceAdminController, h, 'KEPALA_CABANG'), false);
    assert.equal(await allowed(CommerceAdminController, h, 'SUPERADMIN'), true);
  }
  for (const h of [C.orders, C.confirm]) assert.equal(await allowed(CommerceAdminController, h, 'KEPALA_CABANG'), true);
});

test('Overview stok: Kasir ditolak, Kepala Cabang boleh', async () => {
  assert.equal(await allowed(FlowController, FlowController.prototype.overview, 'KASIR'), false);
  assert.equal(await allowed(FlowController, FlowController.prototype.overview, 'KEPALA_CABANG'), true);
});

test('Lembar opname: Kasir tidak menerima modal maupun angka sistem; Kepala Cabang menerima', async () => {
  const prisma = {
    stockCount: { findUnique: async () => ({ id: 'c1', branchId: 'pusat', status: 'DRAFT', lines: [{ productId: 'p1', system: 20, counted: 18 }] }) },
    product: { findMany: async () => [{ id: 'p1', name: 'Gula', code: 'G1', baseUnit: 'pcs', barcode: null, units: [{ conversion: 1, costPrice: 15000, barcode: null }] }] },
  };
  const flow = new FlowController(prisma as never, {} as never);
  const kasir = await flow.count(user('KASIR'), 'c1');
  assert.equal(kasir.rows[0]!.modal, undefined);
  assert.equal(kasir.rows[0]!.system, undefined);
  assert.ok(!JSON.stringify(kasir).includes('15000'));
  const kc = await flow.count(user('KEPALA_CABANG'), 'c1');
  assert.equal(kc.rows[0]!.modal, 15000);
  assert.equal(kc.rows[0]!.delta, -2);
});

test('Penyesuaian stok di laporan tetap khusus Superadmin', async () => {
  assert.equal(await allowed(ReportsController, R.adjustments, 'KEPALA_CABANG'), false);
  assert.equal(await allowed(ReportsController, R.adjustments, 'SUPERADMIN'), true);
});
