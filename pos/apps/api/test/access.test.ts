import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canAccessBranch, canDoAction, hasRole, visibleBranchIds, type AccessUser } from '../src/common/access';
import { DEFAULT_ACTION_PERMISSIONS } from '../src/common/default-permissions';

const admin: AccessUser = { id: 'a', role: 'SUPERADMIN', allBranches: true, branchIds: [], isActive: true };
const kacab: AccessUser = { id: 'k', role: 'KEPALA_CABANG', allBranches: false, branchIds: ['tambun'], isActive: true };
const kasir: AccessUser = { id: 's', role: 'KASIR', allBranches: false, branchIds: ['tambun'], isActive: true };
const rule = (key: string) => {
  const p = DEFAULT_ACTION_PERMISSIONS.find((x) => x.key === key)!;
  return { allowedRoles: p.allowedRoles, isActive: true };
};

test('penyesuaian stok hanya Superadmin', () => {
  assert.equal(canDoAction(admin, rule('stock.adjust')), true);
  assert.equal(canDoAction(kacab, rule('stock.adjust')), false);
  assert.equal(canDoAction(kasir, rule('stock.adjust')), false);
});

test('PO: Kepala Cabang buat & rilis stok, persetujuan hanya Superadmin', () => {
  assert.equal(canDoAction(kacab, rule('purchase.create')), true);
  assert.equal(canDoAction(kacab, rule('purchase.receive')), true);
  assert.equal(canDoAction(kacab, rule('purchase.approve')), false);
  assert.equal(canDoAction(kasir, rule('purchase.create')), false);
  assert.equal(canDoAction(admin, rule('purchase.approve')), true);
});

test('ubah metode bayar: Kepala Cabang boleh, Kasir tidak', () => {
  assert.equal(canDoAction(kacab, rule('transactions.change_payment_method')), true);
  assert.equal(canDoAction(kasir, rule('transactions.change_payment_method')), false);
});

test('izin nonaktif atau tidak ada menolak semua kecuali Superadmin', () => {
  assert.equal(canDoAction(kacab, { allowedRoles: ['KEPALA_CABANG'], isActive: false }), false);
  assert.equal(canDoAction(kacab, null), false);
  assert.equal(canDoAction(admin, null), true);
});

test('user nonaktif ditolak walau Superadmin', () => {
  assert.equal(canDoAction({ ...admin, isActive: false }, null), false);
  assert.equal(canAccessBranch({ ...admin, isActive: false }, 'tambun'), false);
});

test('akses cabang mengikuti penugasan', () => {
  assert.equal(canAccessBranch(kacab, 'tambun'), true);
  assert.equal(canAccessBranch(kacab, 'kecapi'), false);
  assert.equal(canAccessBranch(admin, 'kecapi'), true);
  assert.deepEqual(visibleBranchIds(kasir), ['tambun']);
  assert.equal(visibleBranchIds(admin), undefined);
});

test('filter peran', () => {
  assert.equal(hasRole(kasir, ['SUPERADMIN']), false);
  assert.equal(hasRole(kasir, []), true);
  assert.equal(hasRole(admin, ['SUPERADMIN']), true);
});
