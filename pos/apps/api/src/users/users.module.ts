import { BadRequestException, Body, Controller, Get, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { ARGON2_OPTIONS, newPasswordSchema } from '../auth/password';
import { checkUserChange } from './user-rules';
import { z } from 'zod';
import { CurrentUser, Roles } from '../common/decorators';
import { ROLES } from '../common/roles';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_SETTINGS } from '../common/default-settings';

const newUserSchema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, 'Username 3-32 karakter (huruf kecil, angka, . _ -)'),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(20).optional(),
  role: z.enum(ROLES),
  password: newPasswordSchema,
  homeBranchId: z.string().optional(),
  branchIds: z.array(z.string()).default([]),
});
const editUserSchema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, 'Username 3-32 karakter (huruf kecil, angka, . _ -)').optional(),
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(20).optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
  branchIds: z.array(z.string()).optional(),
  homeBranchId: z.string().nullable().optional(),
  resetPassword: newPasswordSchema.optional(),
  unlock: z.boolean().optional(),
  clearPin: z.boolean().optional(),
});

const permissionUpdateSchema = z.object({
  allowedRoles: z.array(z.enum(ROLES)).max(3),
  isActive: z.boolean(),
});

const settingSchema = z.object({ value: z.unknown() });

@Controller()
export class UsersController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Data User (Fase 0: baca saja; tambah/ubah user di Fase 5). */
  @Roles('SUPERADMIN')
  @Get('users')
  async users() {
    const rows = await this.prisma.user.findMany({
      select: {
        id: true, username: true, name: true, role: true, phone: true, isActive: true, allBranches: true, pinHash: true, lockedUntil: true,
        lastLoginAt: true, homeBranchId: true, homeBranch: { select: { code: true, name: true } },
        branches: { select: { branch: { select: { id: true, code: true, name: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(({ pinHash, lockedUntil, ...u }) => ({ ...u, hasPin: !!pinHash, locked: !!lockedUntil && lockedUntil > new Date() }));
  }

  /** Hapus akun yang belum punya riwayat transaksi/shift; selain itu harus diarsipkan. */
  @Roles('SUPERADMIN')
  @Post('users/:id/delete')
  async deleteUser(@CurrentUser() me: SessionUser, @Param('id') id: string) {
    if (id === me.id) throw new BadRequestException('Kamu tidak bisa menghapus akunmu sendiri');
    const t = await this.prisma.user.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('User tidak ditemukan');
    if (t.role === 'SUPERADMIN' && (await this.prisma.user.count({ where: { role: 'SUPERADMIN' } })) < 2) throw new BadRequestException('Harus ada minimal satu Superadmin');
    const used = (await this.prisma.sale.count({ where: { cashierId: id } })) + (await this.prisma.shift.count({ where: { cashierId: id } }));
    if (used) throw new BadRequestException(`${t.name} sudah punya transaksi atau shift. Gunakan Arsipkan supaya riwayatnya tetap utuh.`);
    await this.prisma.session.deleteMany({ where: { userId: id } }).catch(() => undefined);
    await this.prisma.user.delete({ where: { id } });
    await this.audit.log({ action: 'user.delete', userId: me.id, entity: 'User', entityId: id });
    return { ok: true };
  }

  @Roles('SUPERADMIN')
  @Post('users')
  async createUser(@CurrentUser() me: SessionUser, @Body(new ZodPipe(newUserSchema)) b: z.infer<typeof newUserSchema>) {
    // Akses cabang kosong = semua cabang.
    const exists = await this.prisma.user.findUnique({ where: { username: b.username } });
    if (exists) throw new BadRequestException('Username sudah dipakai');
    const u = await this.prisma.user.create({
      data: {
        username: b.username, name: b.name, phone: b.phone, role: b.role, passwordHash: await hash(b.password, ARGON2_OPTIONS),
        allBranches: b.role === 'SUPERADMIN' || b.branchIds.length === 0, homeBranchId: b.homeBranchId ?? b.branchIds[0],
        branches: { create: b.branchIds.map((branchId) => ({ branchId })) },
      },
      select: { id: true, username: true },
    });
    await this.audit.log({ action: 'user.create', userId: me.id, entity: 'User', entityId: u.id });
    return u;
  }

  /** Ubah user: nama, peran, cabang, arsip, reset sandi, buka kunci. Aturan keselamatan di user-rules. */
  @Roles('SUPERADMIN')
  @Patch('users/:id')
  async editUser(@CurrentUser() me: SessionUser, @Param('id') id: string, @Body(new ZodPipe(editUserSchema)) b: z.infer<typeof editUserSchema>) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('User tidak ditemukan');
    const activeSuperadmins = await this.prisma.user.count({ where: { role: 'SUPERADMIN', isActive: true } });
    const err = checkUserChange({ actorId: me.id, targetId: id, targetRole: target.role, targetActive: target.isActive, activeSuperadmins, newRole: b.role, newActive: b.isActive });
    if (err) throw new BadRequestException(err);
    if (b.username && b.username !== target.username && (await this.prisma.user.findUnique({ where: { username: b.username } }))) throw new BadRequestException('Username sudah dipakai');
    const { branchIds, resetPassword, unlock, clearPin, ...rest } = b;
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          ...rest,
          ...(rest.role || branchIds ? { allBranches: (rest.role ?? target.role) === 'SUPERADMIN' || (branchIds !== undefined && branchIds.length === 0) } : {}),
          ...(resetPassword ? { passwordHash: await hash(resetPassword, ARGON2_OPTIONS) } : {}),
          ...(unlock ? { failedLoginCount: 0, lockedUntil: null } : {}),
          ...(clearPin ? { pinHash: null } : {}),
        },
      });
      if (branchIds) {
        await tx.userBranch.deleteMany({ where: { userId: id } });
        await tx.userBranch.createMany({ data: branchIds.map((branchId) => ({ userId: id, branchId })) });
      }
      if (resetPassword || b.isActive === false) await tx.session.deleteMany({ where: { userId: id } });
    });
    await this.audit.log({ action: 'user.update', userId: me.id, entity: 'User', entityId: id, data: { fields: Object.keys(b).filter((k) => k !== 'resetPassword') } });
    return { ok: true };
  }

  /** Halaman Izin Aksi. */
  @Roles('SUPERADMIN')
  @Get('permissions')
  permissions() {
    return this.prisma.actionPermission.findMany({ orderBy: [{ category: 'asc' }, { key: 'asc' }] });
  }

  @Roles('SUPERADMIN')
  @Patch('permissions/:key')
  async updatePermission(
    @Param('key') key: string,
    @Body(new ZodPipe(permissionUpdateSchema)) body: z.infer<typeof permissionUpdateSchema>,
    @CurrentUser() user: SessionUser,
  ) {
    const before = await this.prisma.actionPermission.findUniqueOrThrow({ where: { key } });
    const after = await this.prisma.actionPermission.update({ where: { key }, data: body });
    await this.audit.log({
      action: 'permission.update', userId: user.id, entity: 'ActionPermission', entityId: key,
      data: { before: { allowedRoles: before.allowedRoles, isActive: before.isActive }, after: body },
    });
    return after;
  }

  /** Global Settings. Baca: semua user login (dipakai menu & poin). Ubah: Superadmin, tercatat di audit log. */
  @Get('settings')
  async settings(@CurrentUser() u: SessionUser) {
    const rows = await this.prisma.setting.findMany({ orderBy: [{ group: 'asc' }, { key: 'asc' }] });
    const open = rows.filter((r) => !['payment_gateway', 'shop_catalog', 'shop_store'].includes(r.key));
    return u.role === 'SUPERADMIN' ? open : open.filter((r) => !/pin|secret|key$/i.test(r.key));
  }

  @Roles('SUPERADMIN')
  @Patch('settings/:key')
  async updateSetting(@Param('key') key: string, @Body(new ZodPipe(settingSchema)) b: z.infer<typeof settingSchema>, @CurrentUser() user: SessionUser) {
    let before = await this.prisma.setting.findUnique({ where: { key } });
    if (!before) {
      const d = DEFAULT_SETTINGS.find((x) => x.key === key);
      if (!d) throw new NotFoundException('Pengaturan tidak ditemukan');
      before = await this.prisma.setting.create({ data: { ...d, value: d.value as never } });
    }
    const ok = before.type === 'boolean' ? typeof b.value === 'boolean' : before.type === 'number' ? typeof b.value === 'number' && Number.isFinite(b.value) : before.type === 'string' || before.type === 'select' ? typeof b.value === 'string' : b.value !== null && typeof b.value === 'object';
    if (!ok) throw new BadRequestException(`Nilai harus bertipe ${before.type}`);
    const after = await this.prisma.setting.update({ where: { key }, data: { value: b.value as never } });
    await this.audit.log({ action: 'setting.update', userId: user.id, entity: 'Setting', entityId: key, data: { before: before.value, after: b.value } });
    return after;
  }
}

@Module({ controllers: [UsersController] })
export class UsersModule {}
