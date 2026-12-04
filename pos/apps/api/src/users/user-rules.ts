/** Aturan keselamatan perubahan user (murni). Mengembalikan pesan error atau null. */
export interface UserChange {
  actorId: string; targetId: string; targetRole: string; targetActive: boolean;
  activeSuperadmins: number; newRole?: string; newActive?: boolean;
}
export function checkUserChange(c: UserChange): string | null {
  const deactivating = c.newActive === false && c.targetActive;
  const demoting = c.newRole !== undefined && c.newRole !== 'SUPERADMIN' && c.targetRole === 'SUPERADMIN';
  if (c.actorId === c.targetId && deactivating) return 'Tidak bisa menonaktifkan akun sendiri';
  if (c.actorId === c.targetId && demoting) return 'Tidak bisa menurunkan peran akun sendiri';
  if (c.targetRole === 'SUPERADMIN' && (deactivating || demoting) && c.activeSuperadmins <= 1) return 'Tidak bisa menghapus Superadmin terakhir';
  return null;
}
