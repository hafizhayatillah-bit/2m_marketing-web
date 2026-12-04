import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkUserChange } from '../src/users/user-rules';

const base = { actorId: 'a', targetId: 'b', targetRole: 'KASIR', targetActive: true, activeSuperadmins: 2 };
test('nonaktifkan user biasa boleh', () => assert.equal(checkUserChange({ ...base, newActive: false }), null));
test('tidak boleh menonaktifkan / menurunkan diri sendiri', () => {
  assert.ok(checkUserChange({ ...base, targetId: 'a', newActive: false }));
  assert.ok(checkUserChange({ ...base, targetId: 'a', targetRole: 'SUPERADMIN', newRole: 'KASIR' }));
});
test('Superadmin terakhir tidak bisa dinonaktifkan atau diturunkan', () => {
  assert.ok(checkUserChange({ ...base, targetRole: 'SUPERADMIN', activeSuperadmins: 1, newActive: false }));
  assert.ok(checkUserChange({ ...base, targetRole: 'SUPERADMIN', activeSuperadmins: 1, newRole: 'KASIR' }));
  assert.equal(checkUserChange({ ...base, targetRole: 'SUPERADMIN', activeSuperadmins: 2, newActive: false }), null);
});
