/** Peran disalin dari enum Prisma supaya logika murni bisa dites tanpa database. */
export const ROLES = ['SUPERADMIN', 'KEPALA_CABANG', 'KASIR'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  SUPERADMIN: 'Superadmin',
  KEPALA_CABANG: 'Kepala Cabang',
  KASIR: 'Kasir',
};
