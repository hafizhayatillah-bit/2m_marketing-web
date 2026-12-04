import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from './roles';
import type { SessionUser } from '../auth/session-user';

export const IS_PUBLIC = 'isPublic';
/** Endpoint tanpa login (login, health). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES_KEY = 'roles';
/** Batasi endpoint ke peran tertentu. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const ACTION_KEY = 'action';
/** Wajib punya izin aksi (halaman Izin Aksi). Superadmin selalu lolos. */
export const RequireAction = (key: string) => SetMetadata(ACTION_KEY, key);

/** Ambil user yang sedang login di controller. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): SessionUser => {
  return ctx.switchToHttp().getRequest().user;
});
