import {
  CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ACTION_KEY, IS_PUBLIC, ROLES_KEY } from '../common/decorators';
import { canDoAction, hasRole } from '../common/access';
import type { Role } from '../common/roles';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { SESSION_COOKIE } from './session-token';
import type { SessionUser } from './session-user';

/** Guard global: semua endpoint wajib login kecuali yang ditandai @Public(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest<Request & { user?: SessionUser }>();
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (!token) throw new UnauthorizedException('Silakan login terlebih dahulu');
    const user = await this.auth.resolveSession(token);
    if (!user) throw new UnauthorizedException('Sesi berakhir, silakan login ulang');
    req.user = user;
    return true;
  }
}

/** Guard global: cek @Roles() dan @RequireAction() bila dipasang. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const user = ctx.switchToHttp().getRequest<{ user?: SessionUser }>().user;
    if (!user) throw new UnauthorizedException();

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets) ?? [];
    if (!hasRole(user, roles)) throw new ForbiddenException('Peran Anda tidak boleh mengakses fitur ini');

    const actionKey = this.reflector.getAllAndOverride<string>(ACTION_KEY, targets);
    if (actionKey) {
      const rule = await this.prisma.actionPermission.findUnique({ where: { key: actionKey } });
      if (!canDoAction(user, rule)) throw new ForbiddenException('Anda tidak punya izin untuk aksi ini');
    }
    return true;
  }
}
