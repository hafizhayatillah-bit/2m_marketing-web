import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { z } from 'zod';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentUser, Public, Roles } from '../common/decorators';
import { ZodPipe } from '../common/zod-pipe';
import { AuthService } from './auth.service';
import { ARGON2_OPTIONS, changePasswordSchema, loginSchema } from './password';

const pinSchema = z.object({ currentPassword: z.string().min(1).max(200), pin: z.string().regex(/^\d{4,8}$/, 'PIN 4–8 angka').nullable() });
import { SESSION_COOKIE } from './session-token';
import type { SessionUser } from './session-user';
import { PrismaService } from '../prisma/prisma.service';
import { ROLE_LABEL } from '../common/roles';
import { canSetPin, KIOSK_CONFIRM_ACTION, pinScopeOverlap } from '../commerce/kiosk-staff-rules';

type LoginBody = { username: string; password: string };
type ChangePasswordBody = { currentPassword: string; newPassword: string };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly prisma: PrismaService) {}

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      maxAge: this.auth.sessionTtl,
    };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(loginSchema)) body: LoginBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, mustChangePassword } = await this.auth.login(body.username, body.password, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    res.cookie(SESSION_COOKIE, token, this.cookieOptions());
    return { ok: true, mustChangePassword };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user: SessionUser) {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await this.auth.logout(token, user.id);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  async me(@CurrentUser() user: SessionUser) {
    const branches = await this.prisma.branch.findMany({
      where: user.role === 'SUPERADMIN' || user.allBranches ? { isActive: true } : { id: { in: user.branchIds }, isActive: true },
      select: { id: true, code: true, name: true, type: true },
      orderBy: { code: 'asc' },
    });
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      roleLabel: ROLE_LABEL[user.role],
      mustChangePassword: user.mustChangePassword,
      homeBranchId: user.homeBranchId,
      branches,
    };
  }

  @Post('change-password')
  @HttpCode(200)
  async changePassword(@CurrentUser() user: SessionUser, @Body(new ZodPipe(changePasswordSchema)) body: ChangePasswordBody) {
    await this.auth.changePassword(user, body.currentPassword, body.newPassword);
    return { ok: true };
  }

  /**
   * PIN pribadi: Kepala Cabang / Superadmin (selisih kas, panel staf kiosk, lepas pairing kiosk),
   * dan Kasir yang punya izin Konfirmasi bayar kiosk (WP-08). Wajib kata sandi saat ini.
   */
  @Post('pin')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async setPin(@CurrentUser() user: SessionUser, @Body(new ZodPipe(pinSchema)) b: z.infer<typeof pinSchema>) {
    if (!canSetPin(user, await this.kioskRule())) throw new ForbiddenException('PIN untuk Kasir hanya kalau punya izin Konfirmasi bayar kiosk');
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await verify(u.passwordHash, b.currentPassword))) throw new BadRequestException('Kata sandi salah');
    if (b.pin && (await this.pinTaken(user, b.pin))) throw new BadRequestException('PIN ini sudah dipakai karyawan lain. Pilih PIN lain.');
    await this.prisma.user.update({ where: { id: user.id }, data: { pinHash: b.pin ? await hash(b.pin, ARGON2_OPTIONS) : null } });
    return { ok: true, hasPin: !!b.pin };
  }

  @Get('pin')
  async hasPin(@CurrentUser() user: SessionUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { pinHash: true } });
    return { hasPin: !!u.pinHash, canSetPin: canSetPin(user, await this.kioskRule()) };
  }

  private kioskRule() {
    return this.prisma.actionPermission.findUnique({ where: { key: KIOSK_CONFIRM_ACTION } });
  }

  /** PIN sama dengan karyawan lain yang bisa bertemu di kiosk/cabang yang sama → panel staf tidak tahu siapa yang menandai lunas. */
  private async pinTaken(user: SessionUser, pin: string): Promise<boolean> {
    const others = await this.prisma.user.findMany({
      where: { id: { not: user.id }, isActive: true, pinHash: { not: null } },
      select: { id: true, role: true, allBranches: true, isActive: true, pinHash: true, branches: { select: { branchId: true } } },
    });
    for (const o of others) {
      const access = { id: o.id, role: o.role, allBranches: o.allBranches, isActive: o.isActive, branchIds: o.branches.map((x) => x.branchId) };
      if (pinScopeOverlap(user, access) && o.pinHash && (await verify(o.pinHash, pin).catch(() => false))) return true;
    }
    return false;
  }

  /** Riwayat sesi aktif user (ikon monitor di Data User). */
  @Roles('SUPERADMIN')
  @Get('sessions/:userId')
  sessions(@Param('userId') userId: string) {
    return this.auth.listSessions(userId);
  }

  @Roles('SUPERADMIN')
  @Post('sessions/:sessionId/revoke')
  @HttpCode(200)
  async revoke(@Param('sessionId') sessionId: string, @CurrentUser() user: SessionUser) {
    await this.auth.revokeSession(sessionId, user.id);
    return { ok: true };
  }
}
