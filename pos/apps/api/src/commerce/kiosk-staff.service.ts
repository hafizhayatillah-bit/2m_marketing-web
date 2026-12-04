import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';
import type { AccessUser } from '../common/access';
import { PrismaService } from '../prisma/prisma.service';
import { CommerceService } from './commerce.service';
import { hashCode } from './commerce-rules';
import {
  canOpenStaffPanel, canUnpairKiosk, KIOSK_CONFIRM_ACTION, pinFailed, pinLockedFor, STAFF_SESSION_MS, type PinLock,
} from './kiosk-staff-rules';

type Device = Awaited<ReturnType<CommerceService['deviceFromToken']>>;
export type StaffUser = AccessUser & { name: string };
interface StaffSession { userId: string; deviceId: string; branchId: string; exp: number }

/**
 * Panel staf kiosk swalayan (#4) dan lepas pairing pakai PIN (#11).
 * PIN dicocokkan dengan PIN pribadi karyawan (`User.pinHash`). Kunci salah PIN & sesi disimpan di memori
 * (satu container API, lihat keputusan #6); restart API = sesi staf hilang dan PIN dimasukkan lagi.
 */
@Injectable()
export class KioskStaffService {
  private readonly locks = new Map<string, PinLock>();
  private readonly sessions = new Map<string, StaffSession>();
  /** Bisa diganti di tes. */
  now = () => Date.now();

  constructor(private readonly prisma: PrismaService, private readonly commerce: CommerceService) {}

  // ---------- PIN ----------
  /** Karyawan aktif ber-PIN yang mungkin bertugas di cabang ini (Superadmin / semua cabang / ditugaskan). */
  private async staffOf(branchId: string): Promise<(StaffUser & { pinHash: string })[]> {
    const rows = await this.prisma.user.findMany({
      where: { isActive: true, pinHash: { not: null }, OR: [{ role: 'SUPERADMIN' }, { allBranches: true }, { branches: { some: { branchId } } }] },
      select: { id: true, name: true, role: true, allBranches: true, isActive: true, pinHash: true, branches: { select: { branchId: true } } },
    });
    return rows.map((r) => ({ id: r.id, name: r.name, role: r.role, allBranches: r.allBranches, isActive: r.isActive, pinHash: r.pinHash ?? '', branchIds: r.branches.map((b) => b.branchId) }));
  }

  /**
   * Cocokkan PIN di antara karyawan yang lolos `allowed`. Salah 5× = perangkat terkunci 1 menit.
   * PIN karyawan yang tidak berhak dihitung salah, supaya tidak ketahuan PIN siapa yang benar.
   */
  private async matchPin(dev: Device, pin: string, allowed: (u: StaffUser) => boolean): Promise<StaffUser> {
    const now = this.now();
    const wait = pinLockedFor(this.locks.get(dev.id), now);
    if (wait) throw new BadRequestException(`PIN salah 5 kali. Coba lagi ${wait} detik.`);
    const hits: StaffUser[] = [];
    for (const u of (await this.staffOf(dev.branchId)).filter(allowed)) {
      if (u.pinHash && (await verify(u.pinHash, pin).catch(() => false))) { const { pinHash: _h, ...rest } = u; hits.push(rest); }
    }
    if (hits.length === 0) {
      const next = pinFailed(this.locks.get(dev.id), now);
      this.locks.set(dev.id, next);
      throw new BadRequestException(next.lockedUntil ? 'PIN salah 5 kali. Kiosk terkunci 1 menit.' : 'PIN salah atau tidak punya izin.');
    }
    this.locks.delete(dev.id);
    if (hits.length > 1) throw new BadRequestException('PIN ini dipakai lebih dari satu karyawan. Minta masing-masing mengganti PIN di menu PIN Saya.');
    return hits[0]!;
  }

  private async rule() {
    return this.prisma.actionPermission.findUnique({ where: { key: KIOSK_CONFIRM_ACTION } });
  }

  private async requireSwalayan(branchId: string) {
    if (!(await this.commerce.settings(branchId)).store.swalayan) throw new ForbiddenException('Panel staf hanya untuk kiosk swalayan');
  }

  private audit(action: string, user: StaffUser, dev: Device, entity: string, entityId: string, data: Record<string, unknown>) {
    return this.prisma.auditLog.create({ data: { action, userId: user.id, branchId: dev.branchId, entity, entityId, data: { ...data, deviceId: dev.id, deviceName: dev.name } as never } }).catch(() => undefined);
  }

  // ---------- Sesi panel staf ----------
  async login(deviceToken: string | undefined, pin: string) {
    const dev = await this.commerce.deviceFromToken(deviceToken);
    await this.requireSwalayan(dev.branchId);
    const rule = await this.rule();
    const u = await this.matchPin(dev, pin, (x) => canOpenStaffPanel(x, dev.branchId, rule));
    const now = this.now();
    for (const [k, s] of this.sessions) if (s.exp <= now) this.sessions.delete(k);
    const token = randomBytes(32).toString('hex');
    const exp = now + STAFF_SESSION_MS;
    this.sessions.set(hashCode(token), { userId: u.id, deviceId: dev.id, branchId: dev.branchId, exp });
    await this.audit('kiosk.staff_login', u, dev, 'KioskDevice', dev.id, {});
    return { token, name: u.name, expiresAt: new Date(exp).toISOString() };
  }

  /** Sesi valid untuk perangkat ini, dan karyawannya masih aktif + masih punya izin & akses cabang. */
  private async session(deviceToken: string | undefined, staffToken: string | undefined): Promise<{ dev: Device; staff: StaffUser; exp: number }> {
    const dev = await this.commerce.deviceFromToken(deviceToken);
    const key = staffToken ? hashCode(staffToken) : '';
    const s = key ? this.sessions.get(key) : undefined;
    const ended = () => { if (key) this.sessions.delete(key); return new UnauthorizedException('Sesi staf berakhir. Masukkan PIN lagi.'); };
    if (!s || s.exp <= this.now() || s.deviceId !== dev.id || s.branchId !== dev.branchId) throw ended();
    const row = await this.prisma.user.findUnique({ where: { id: s.userId }, select: { id: true, name: true, role: true, allBranches: true, isActive: true, branches: { select: { branchId: true } } } });
    const staff: StaffUser | null = row ? { id: row.id, name: row.name, role: row.role, allBranches: row.allBranches, isActive: row.isActive, branchIds: row.branches.map((b) => b.branchId) } : null;
    if (!staff || !canOpenStaffPanel(staff, dev.branchId, await this.rule())) throw ended();
    await this.requireSwalayan(dev.branchId);
    return { dev, staff, exp: s.exp };
  }

  logout(staffToken: string | undefined) {
    if (staffToken) this.sessions.delete(hashCode(staffToken));
    return { ok: true };
  }

  /** Pesanan kiosk cabang ini: semua yang menunggu bayar + 10 terakhir. */
  async orders(deviceToken: string | undefined, staffToken: string | undefined) {
    const { dev, staff, exp } = await this.session(deviceToken, staffToken);
    const base = { branchId: dev.branchId, channel: 'KIOSK' as const };
    const [pending, recent] = await Promise.all([
      this.prisma.order.findMany({ where: { ...base, status: 'MENUNGGU_BAYAR' }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.order.findMany({ where: { ...base, status: { not: 'MENUNGGU_BAYAR' } }, orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);
    return { staff: staff.name, expiresAt: new Date(exp).toISOString(), pending: await this.commerce.viewMany(pending), recent: await this.commerce.viewMany(recent) };
  }

  /** Pesanan kiosk cabang perangkat ini yang masih menunggu bayar. */
  private async pendingOrder(dev: Device, id: string) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o || o.branchId !== dev.branchId || o.channel !== 'KIOSK') throw new NotFoundException('Pesanan tidak ditemukan di kiosk cabang ini');
    if (o.status !== 'MENUNGGU_BAYAR') throw new BadRequestException('Pesanan ini sudah tidak menunggu pembayaran');
    return o;
  }

  async confirm(deviceToken: string | undefined, staffToken: string | undefined, id: string) {
    const { dev, staff } = await this.session(deviceToken, staffToken);
    const o = await this.pendingOrder(dev, id);
    const view = await this.commerce.confirmManual(staff, id);
    await this.commerce.logOrder(id, 'Lunas dikonfirmasi di kiosk', `${staff.name} · ${dev.name}`).catch(() => undefined);
    await this.audit('kiosk.confirm_payment', staff, dev, 'Order', id, { number: o.number, total: o.total });
    return view;
  }

  async cancel(deviceToken: string | undefined, staffToken: string | undefined, id: string) {
    const { dev, staff } = await this.session(deviceToken, staffToken);
    const o = await this.pendingOrder(dev, id);
    await this.commerce.moveOrder(staff, id, 'BATAL', `Dibatalkan di kiosk ${dev.name}`);
    await this.audit('kiosk.cancel_order', staff, dev, 'Order', id, { number: o.number, total: o.total });
    return this.commerce.view(id);
  }

  // ---------- Lepas pairing (#11, semua cabang) ----------
  /** PIN Kepala Cabang cabang ini / Superadmin. Token perangkat dicabut di server, jadi perlu kode pairing baru. */
  async unpair(deviceToken: string | undefined, pin: string) {
    const dev = await this.commerce.deviceFromToken(deviceToken);
    const u = await this.matchPin(dev, pin, (x) => canUnpairKiosk(x, dev.branchId));
    await this.prisma.kioskDevice.update({ where: { id: dev.id }, data: { tokenHash: null, pairedAt: null } });
    for (const [k, s] of this.sessions) if (s.deviceId === dev.id) this.sessions.delete(k);
    await this.audit('kiosk.unpair', u, dev, 'KioskDevice', dev.id, {});
    return { ok: true, name: u.name };
  }
}
