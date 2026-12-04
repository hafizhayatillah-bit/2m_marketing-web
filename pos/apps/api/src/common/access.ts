/**
 * Aturan akses murni (tanpa database) supaya mudah dites.
 * Dipakai oleh guard NestJS dan bisa dipakai ulang di modul lain.
 */
import type { Role } from './roles';

export interface AccessUser {
  id: string;
  role: Role;
  allBranches: boolean;
  branchIds: string[];
  isActive: boolean;
}

export interface ActionRule {
  allowedRoles: Role[];
  isActive: boolean;
}

/** Superadmin selalu boleh. Peran lain dicek ke daftar Izin Aksi yang aktif. */
export function canDoAction(user: AccessUser, rule: ActionRule | null | undefined): boolean {
  if (!user.isActive) return false;
  if (user.role === 'SUPERADMIN') return true;
  if (!rule || !rule.isActive) return false;
  return rule.allowedRoles.includes(user.role);
}

/** User hanya boleh menyentuh data cabang yang ditugaskan. */
export function canAccessBranch(user: AccessUser, branchId: string | null | undefined): boolean {
  if (!user.isActive || !branchId) return false;
  if (user.role === 'SUPERADMIN' || user.allBranches) return true;
  return user.branchIds.includes(branchId);
}

/** Filter daftar cabang yang boleh dilihat user (undefined = semua). */
export function visibleBranchIds(user: AccessUser): string[] | undefined {
  if (user.role === 'SUPERADMIN' || user.allBranches) return undefined;
  return user.branchIds;
}

export function hasRole(user: AccessUser, roles: readonly Role[]): boolean {
  return user.isActive && (roles.length === 0 || roles.includes(user.role));
}
