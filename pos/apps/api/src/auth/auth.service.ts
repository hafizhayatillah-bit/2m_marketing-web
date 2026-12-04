import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { afterFailure, afterSuccess, isLocked, minutesLeft } from './lockout';
import { ARGON2_OPTIONS } from './password';
import { hashSessionToken, newSessionToken } from './session-token';
import type { SessionUser } from './session-user';

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

@Injectable()
export class AuthService {
  private readonly policy = {
    maxAttempts: num(process.env.LOGIN_MAX_ATTEMPTS, 5),
    lockMinutes: num(process.env.LOGIN_LOCK_MINUTES, 15),
  };
  private readonly sessionTtlMs = num(process.env.SESSION_TTL_HOURS, 12) * 3600_000;
  /** Hash palsu supaya waktu respons sama walau username tidak ada (mencegah tebak username). */
  private dummyHash: Promise<string> = hash('dummy-password-for-timing', ARGON2_OPTIONS);

  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  get sessionTtl() {
    return this.sessionTtlMs;
  }

  async login(username: string, password: string, meta: { ip?: string; userAgent?: string }) {
    const now = new Date();
    const user = await this.prisma.user.findUnique({ where: { username } });

    if (!user || !user.isActive) {
      await verify(await this.dummyHash, password).catch(() => false);
      await this.audit.log({ action: 'auth.login_failed', data: { username, reason: 'unknown_or_inactive' }, ip: meta.ip });
      throw new UnauthorizedException('Username atau kata sandi salah');
    }

    if (isLocked(user, now)) {
      await this.audit.log({ action: 'auth.login_blocked', userId: user.id, ip: meta.ip });
      throw new ForbiddenException(`Akun terkunci. Coba lagi dalam ${minutesLeft(user, now)} menit.`);
    }

    const ok = await verify(user.passwordHash, password).catch(() => false);
    if (!ok) {
      const next = afterFailure(user, this.policy, now);
      await this.prisma.user.update({ where: { id: user.id }, data: next });
      await this.audit.log({ action: 'auth.login_failed', userId: user.id, data: { attempts: next.failedLoginCount }, ip: meta.ip });
      if (next.lockedUntil) {
        throw new ForbiddenException(`Gagal ${this.policy.maxAttempts} kali, akun terkunci ${this.policy.lockMinutes} menit.`);
      }
      const left = this.policy.maxAttempts - next.failedLoginCount;
      throw new UnauthorizedException(`Username atau kata sandi salah. Sisa percobaan: ${left}.`);
    }

    const token = newSessionToken();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { ...afterSuccess(), lastLoginAt: now } }),
      this.prisma.session.create({
        data: {
          tokenHash: hashSessionToken(token),
          userId: user.id,
          ip: meta.ip,
          userAgent: meta.userAgent?.slice(0, 300),
          expiresAt: new Date(now.getTime() + this.sessionTtlMs),
        },
      }),
    ]);
    await this.audit.log({ action: 'auth.login', userId: user.id, ip: meta.ip });
    return { token, mustChangePassword: user.mustChangePassword };
  }

  async resolveSession(token: string): Promise<SessionUser | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      include: { user: { include: { branches: true } } },
    });
    const now = new Date();
    if (!session || session.revokedAt || session.expiresAt <= now || !session.user.isActive) return null;
    // Perbarui "terakhir aktif" paling sering tiap 5 menit supaya tidak membebani database.
    if (now.getTime() - session.lastSeenAt.getTime() > 5 * 60_000) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: now } });
    }
    const u = session.user;
    return {
      id: u.id,
      username: u.username,
      name: u.name,
      role: u.role,
      isActive: u.isActive,
      allBranches: u.allBranches,
      branchIds: u.branches.map((b) => b.branchId),
      homeBranchId: u.homeBranchId,
      mustChangePassword: u.mustChangePassword,
      sessionId: session.id,
    };
  }

  async logout(token: string, userId?: string) {
    await this.prisma.session.updateMany({
      where: { tokenHash: hashSessionToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (userId) await this.audit.log({ action: 'auth.logout', userId });
  }

  async changePassword(user: SessionUser, currentPassword: string, newPassword: string) {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const ok = await verify(row.passwordHash, currentPassword).catch(() => false);
    if (!ok) throw new UnauthorizedException('Kata sandi lama salah');
    if (currentPassword === newPassword) throw new ForbiddenException('Kata sandi baru harus berbeda');
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hash(newPassword, ARGON2_OPTIONS), mustChangePassword: false },
      }),
      // Keluarkan sesi lain; sesi yang sedang dipakai tetap jalan.
      this.prisma.session.updateMany({
        where: { userId: user.id, revokedAt: null, NOT: { id: user.sessionId } },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.log({ action: 'auth.password_changed', userId: user.id });
  }

  listSessions(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true, expiresAt: true },
      orderBy: { lastSeenAt: 'desc' },
    });
  }

  async revokeSession(sessionId: string, actorId: string) {
    const s = await this.prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
    await this.audit.log({ action: 'auth.session_revoked', userId: actorId, entity: 'Session', entityId: s.id, data: { targetUserId: s.userId } });
  }
}
