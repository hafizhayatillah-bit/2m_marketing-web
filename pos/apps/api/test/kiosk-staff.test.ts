import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { ARGON2_OPTIONS } from '../src/auth/password';
import { AuthController } from '../src/auth/auth.controller';
import { KioskStaffController } from '../src/commerce/commerce.module';
import { KioskStaffService } from '../src/commerce/kiosk-staff.service';
import {
  canOpenStaffPanel, canSetPin, canUnpairKiosk, KIOSK_CONFIRM_ACTION, pinFailed, pinLockedFor, pinScopeOverlap, STAFF_PIN_LOCK_SECONDS, STAFF_SESSION_MS,
} from '../src/commerce/kiosk-staff-rules';
import { DEFAULT_ACTION_PERMISSIONS } from '../src/common/default-permissions';
import { IS_PUBLIC } from '../src/common/decorators';
import type { Role } from '../src/common/roles';

const JB = 'jatibening-baru', PUSAT = 'pusat';
const acc = (role: Role, branchIds: string[] = [JB], allBranches = false) => ({ id: `u-${role}`, role, allBranches, branchIds, isActive: true });
const KC_ONLY = { allowedRoles: ['KEPALA_CABANG'] as Role[], isActive: true };

// ---------- Aturan murni ----------
test('izin bawaan Konfirmasi bayar kiosk: Kepala Cabang saja (Superadmin selalu), Kasir tidak', () => {
  const p = DEFAULT_ACTION_PERMISSIONS.find((x) => x.key === KIOSK_CONFIRM_ACTION);
  assert.ok(p);
  assert.equal(p.label, 'Konfirmasi bayar kiosk');
  assert.deepEqual(p.allowedRoles, ['KEPALA_CABANG']);
  assert.equal(canOpenStaffPanel(acc('SUPERADMIN', [], true), JB, KC_ONLY), true);
  assert.equal(canOpenStaffPanel(acc('KEPALA_CABANG'), JB, KC_ONLY), true);
  assert.equal(canOpenStaffPanel(acc('KASIR'), JB, KC_ONLY), false);
  assert.equal(canOpenStaffPanel(acc('KASIR'), JB, { allowedRoles: ['KEPALA_CABANG', 'KASIR'], isActive: true }), true);
  // karyawan cabang lain ditolak walau berizin
  assert.equal(canOpenStaffPanel(acc('KEPALA_CABANG', [PUSAT]), JB, KC_ONLY), false);
  // izin dinonaktifkan: hanya Superadmin
  assert.equal(canOpenStaffPanel(acc('KEPALA_CABANG'), JB, { ...KC_ONLY, isActive: false }), false);
});

test('lepas pairing: Kepala Cabang cabang itu / Superadmin, bukan Kasir', () => {
  assert.equal(canUnpairKiosk(acc('SUPERADMIN', [], true), JB), true);
  assert.equal(canUnpairKiosk(acc('KEPALA_CABANG'), JB), true);
  assert.equal(canUnpairKiosk(acc('KEPALA_CABANG', [PUSAT]), JB), false);
  assert.equal(canUnpairKiosk(acc('KASIR'), JB), false);
});

test('PIN Saya: Kasir hanya kalau punya izin; selisih kas tetap bukan urusan Kasir', () => {
  assert.equal(canSetPin(acc('KEPALA_CABANG'), KC_ONLY), true);
  assert.equal(canSetPin(acc('SUPERADMIN', [], true), null), true);
  assert.equal(canSetPin(acc('KASIR'), KC_ONLY), false);
  assert.equal(canSetPin(acc('KASIR'), null), false);
  assert.equal(canSetPin(acc('KASIR'), { allowedRoles: ['KASIR'], isActive: true }), true);
  assert.equal(canSetPin({ ...acc('KEPALA_CABANG'), isActive: false }, KC_ONLY), false);
});

test('cakupan PIN beririsan: cabang sama atau salah satunya semua cabang', () => {
  assert.equal(pinScopeOverlap(acc('KASIR', [JB]), acc('KEPALA_CABANG', [JB, PUSAT])), true);
  assert.equal(pinScopeOverlap(acc('KASIR', [JB]), acc('KASIR', [PUSAT])), false);
  assert.equal(pinScopeOverlap(acc('KASIR', [JB]), acc('SUPERADMIN', [], true)), true);
  assert.equal(pinScopeOverlap(acc('KASIR', [PUSAT]), acc('KEPALA_CABANG', [], true)), true);
});

test('hitungan PIN salah: ke-5 terkunci 60 detik, lalu mulai dari 0', () => {
  let s = pinFailed(undefined, 0);
  for (let i = 2; i <= 4; i++) s = pinFailed(s, 0);
  assert.deepEqual(s, { fails: 4, lockedUntil: 0 });
  s = pinFailed(s, 1000);
  assert.equal(s.lockedUntil, 1000 + STAFF_PIN_LOCK_SECONDS * 1000);
  assert.equal(pinLockedFor(s, 1000), 60);
  assert.equal(pinLockedFor(s, 1000 + 60_000), 0);
  assert.deepEqual(pinFailed(s, 1000 + 61_000), { fails: 1, lockedUntil: 0 });
});

// ---------- Service dengan database tiruan ----------
type U = { id: string; name: string; role: Role; allBranches: boolean; isActive: boolean; pinHash: string | null; branches: { branchId: string }[] };
const PINS = { kacab: '1111', kasir: '2222', kacabPusat: '3333', admin: '9999' };

async function world(opts: { rule?: { allowedRoles: Role[]; isActive: boolean } | null; swalayan?: Record<string, boolean> } = {}) {
  const h = (p: string) => hash(p, ARGON2_OPTIONS);
  const users: U[] = [
    { id: 'kacab-jb', name: 'Bu Kacab JB', role: 'KEPALA_CABANG', allBranches: false, isActive: true, pinHash: await h(PINS.kacab), branches: [{ branchId: JB }] },
    { id: 'kasir-jb', name: 'Kasir JB', role: 'KASIR', allBranches: false, isActive: true, pinHash: await h(PINS.kasir), branches: [{ branchId: JB }] },
    { id: 'kacab-pusat', name: 'Pak Kacab Pusat', role: 'KEPALA_CABANG', allBranches: false, isActive: true, pinHash: await h(PINS.kacabPusat), branches: [{ branchId: PUSAT }] },
    { id: 'admin', name: 'Superadmin', role: 'SUPERADMIN', allBranches: true, isActive: true, pinHash: await h(PINS.admin), branches: [] },
  ];
  const rule = opts.rule === undefined ? { key: KIOSK_CONFIRM_ACTION, ...KC_ONLY } : opts.rule;
  const swalayan = opts.swalayan ?? { [JB]: true, [PUSAT]: false };
  const devices: Record<string, { id: string; name: string; branchId: string }> = {
    'tok-jb': { id: 'dev-jb', name: 'Kiosk JB 1', branchId: JB },
    'tok-jb2': { id: 'dev-jb2', name: 'Kiosk JB 2', branchId: JB },
    'tok-pusat': { id: 'dev-pusat', name: 'Kiosk Pusat', branchId: PUSAT },
  };
  const orders = [
    { id: 'o1', number: 'K2612040001', branchId: JB, channel: 'KIOSK', status: 'MENUNGGU_BAYAR', total: 25000, createdAt: new Date() },
    { id: 'o2', number: 'K2612040002', branchId: JB, channel: 'KIOSK', status: 'SELESAI', total: 10000, createdAt: new Date() },
    { id: 'o3', number: 'K2612040003', branchId: PUSAT, channel: 'KIOSK', status: 'MENUNGGU_BAYAR', total: 5000, createdAt: new Date() },
  ];
  const audit: { data: Record<string, unknown> }[] = [], calls: unknown[][] = [], deviceUpdates: unknown[] = [];
  const pick = (u: U) => ({ ...u });
  const prisma = {
    user: {
      findMany: async () => users.filter((u) => u.isActive && u.pinHash).map(pick),
      findUnique: async ({ where }: { where: { id: string } }) => users.find((u) => u.id === where.id) ?? null,
    },
    actionPermission: { findUnique: async () => rule },
    auditLog: { create: async (a: { data: Record<string, unknown> }) => { audit.push(a); return a; } },
    order: {
      findUnique: async ({ where }: { where: { id: string } }) => orders.find((o) => o.id === where.id) ?? null,
      findMany: async ({ where }: { where: { branchId: string; status: string | { not: string } } }) => orders.filter((o) => o.branchId === where.branchId && (typeof where.status === 'string' ? o.status === where.status : o.status !== where.status.not)),
    },
    kioskDevice: { update: async (a: unknown) => { deviceUpdates.push(a); return a; } },
  };
  const commerce = {
    deviceFromToken: async (t?: string) => { const d = t ? devices[t] : undefined; if (!d) throw new UnauthorizedException('Perangkat tidak dikenali'); return d; },
    settings: async (b?: string) => ({ store: { swalayan: !!(b && swalayan[b]) } }),
    viewMany: async (rows: { id: string; number: string; status: string }[]) => rows.map((o) => ({ id: o.id, number: o.number, status: o.status })),
    view: async (id: string) => ({ id }),
    confirmManual: async (u: { id: string; name: string }, id: string) => { calls.push(['confirmManual', u.id, id]); orders.find((o) => o.id === id)!.status = 'SELESAI'; return { number: 'K2612040001', status: 'SELESAI' }; },
    moveOrder: async (u: { id: string }, id: string, to: string) => { calls.push(['moveOrder', u.id, id, to]); return {}; },
    logOrder: async (id: string, s: string, by: string) => { calls.push(['logOrder', id, s, by]); },
  };
  const svc = new KioskStaffService(prisma as never, commerce as never);
  let clock = 1_000_000;
  svc.now = () => clock;
  return { svc, users, orders, audit, calls, deviceUpdates, tick: (ms: number) => { clock += ms; } };
}

test('PIN salah ditolak; salah 5× → perangkat terkunci 1 menit (PIN benar pun ditolak), lalu bisa lagi', async () => {
  const w = await world();
  await assert.rejects(w.svc.login('tok-jb', '0000'), /PIN salah atau tidak punya izin/);
  for (let i = 2; i <= 4; i++) await assert.rejects(w.svc.login('tok-jb', '0000'), BadRequestException);
  await assert.rejects(w.svc.login('tok-jb', '0000'), /terkunci 1 menit/);
  await assert.rejects(w.svc.login('tok-jb', PINS.kacab), /Coba lagi 60 detik/);
  // kunci per perangkat: kiosk lain di cabang yang sama tidak ikut terkunci
  assert.equal((await w.svc.login('tok-jb2', PINS.kacab)).name, 'Bu Kacab JB');
  w.tick(60_000);
  const s = await w.svc.login('tok-jb', PINS.kacab);
  assert.equal(s.name, 'Bu Kacab JB');
  assert.match(s.token, /^[0-9a-f]{64}$/);
  assert.equal(new Date(s.expiresAt).getTime(), 1_060_000 + STAFF_SESSION_MS);
});

test('karyawan cabang lain ditolak (PIN-nya dihitung salah)', async () => {
  const w = await world();
  await assert.rejects(w.svc.login('tok-jb', PINS.kacabPusat), /PIN salah atau tidak punya izin/);
  // Superadmin boleh di cabang mana pun
  assert.equal((await w.svc.login('tok-jb', PINS.admin)).name, 'Superadmin');
});

test('Kasir tanpa izin ditolak; setelah diberi izin diterima', async () => {
  const tanpa = await world();
  await assert.rejects(tanpa.svc.login('tok-jb', PINS.kasir), /PIN salah atau tidak punya izin/);
  const dengan = await world({ rule: { allowedRoles: ['KEPALA_CABANG', 'KASIR'], isActive: true } });
  assert.equal((await dengan.svc.login('tok-jb', PINS.kasir)).name, 'Kasir JB');
});

test('panel staf hanya di kiosk swalayan; token perangkat wajib', async () => {
  const w = await world();
  await assert.rejects(w.svc.login('tok-pusat', PINS.kacabPusat), ForbiddenException);
  await assert.rejects(w.svc.login(undefined, PINS.kacab), UnauthorizedException);
});

test('PIN yang sama dipakai dua karyawan → ditolak dengan pesan jelas', async () => {
  const w = await world();
  w.users[1]!.pinHash = w.users[0]!.pinHash;
  w.users[1]!.role = 'KEPALA_CABANG';
  await assert.rejects(w.svc.login('tok-jb', PINS.kacab), /dipakai lebih dari satu karyawan/);
});

test('konfirmasi lunas tercatat di audit atas nama karyawan dan perangkat', async () => {
  const w = await world();
  const { token } = await w.svc.login('tok-jb', PINS.kacab);
  const list = await w.svc.orders('tok-jb', token);
  assert.equal(list.staff, 'Bu Kacab JB');
  assert.deepEqual(list.pending.map((o) => o.id), ['o1']);
  assert.deepEqual(list.recent.map((o) => o.id), ['o2']);

  const r = await w.svc.confirm('tok-jb', token, 'o1');
  assert.equal(r.status, 'SELESAI');
  assert.deepEqual(w.calls[0], ['confirmManual', 'kacab-jb', 'o1']);
  assert.deepEqual(w.calls[1], ['logOrder', 'o1', 'Lunas dikonfirmasi di kiosk', 'Bu Kacab JB · Kiosk JB 1']);
  const a = w.audit.find((x) => x.data.action === 'kiosk.confirm_payment');
  assert.deepEqual(a?.data, { action: 'kiosk.confirm_payment', userId: 'kacab-jb', branchId: JB, entity: 'Order', entityId: 'o1', data: { number: 'K2612040001', total: 25000, deviceId: 'dev-jb', deviceName: 'Kiosk JB 1' } });
  // login juga tercatat
  assert.equal(w.audit.filter((x) => x.data.action === 'kiosk.staff_login').length, 1);

  // sudah lunas → tidak bisa dikonfirmasi lagi; pesanan cabang lain tidak terlihat
  await assert.rejects(w.svc.confirm('tok-jb', token, 'o1'), /sudah tidak menunggu/);
  await assert.rejects(w.svc.confirm('tok-jb', token, 'o3'), NotFoundException);
  await assert.rejects(w.svc.cancel('tok-jb', token, 'o404'), NotFoundException);
});

test('batalkan pesanan menunggu bayar: lewat moveOrder dan tercatat', async () => {
  const w = await world();
  const { token } = await w.svc.login('tok-jb', PINS.admin);
  await w.svc.cancel('tok-jb', token, 'o1');
  assert.deepEqual(w.calls[0], ['moveOrder', 'admin', 'o1', 'BATAL']);
  assert.equal(w.audit.find((x) => x.data.action === 'kiosk.cancel_order')?.data.userId, 'admin');
});

test('sesi staf: 5 menit, terikat perangkat, dicek ulang tiap aksi', async () => {
  const w = await world();
  const { token } = await w.svc.login('tok-jb', PINS.kacab);
  await assert.rejects(w.svc.orders('tok-jb', undefined), UnauthorizedException);
  await assert.rejects(w.svc.orders('tok-jb', 'palsu'), UnauthorizedException);
  w.tick(STAFF_SESSION_MS - 1);
  await w.svc.orders('tok-jb', token);
  w.tick(1);
  await assert.rejects(w.svc.orders('tok-jb', token), /Sesi staf berakhir/);

  // karyawan dinonaktifkan di tengah sesi → langsung ditolak
  const s2 = await w.svc.login('tok-jb', PINS.kacab);
  w.users[0]!.isActive = false;
  await assert.rejects(w.svc.confirm('tok-jb', s2.token, 'o1'), UnauthorizedException);
  assert.equal(w.calls.length, 0);

  // keluar panel = token tidak berlaku
  w.users[0]!.isActive = true;
  const s3 = await w.svc.login('tok-jb', PINS.kacab);
  w.svc.logout(s3.token);
  await assert.rejects(w.svc.orders('tok-jb', s3.token), UnauthorizedException);

  // token staf dipakai dari kiosk lain = bocor: ditolak dan langsung hangus di kiosk asalnya juga
  const s4 = await w.svc.login('tok-jb', PINS.kacab);
  await assert.rejects(w.svc.orders('tok-jb2', s4.token), UnauthorizedException);
  await assert.rejects(w.svc.orders('tok-jb', s4.token), UnauthorizedException);
});

test('lepas pairing pakai PIN: Kepala Cabang cabang itu, semua cabang; Kasir berizin ditolak', async () => {
  const w = await world({ rule: { allowedRoles: ['KEPALA_CABANG', 'KASIR'], isActive: true } });
  await assert.rejects(w.svc.unpair('tok-jb', PINS.kasir), /PIN salah atau tidak punya izin/);
  await assert.rejects(w.svc.unpair('tok-jb', PINS.kacabPusat), /PIN salah atau tidak punya izin/);
  // kiosk non-swalayan (Pusat) juga bisa dilepas
  const r = await w.svc.unpair('tok-pusat', PINS.kacabPusat);
  assert.deepEqual(r, { ok: true, name: 'Pak Kacab Pusat' });
  assert.deepEqual(w.deviceUpdates, [{ where: { id: 'dev-pusat' }, data: { tokenHash: null, pairedAt: null } }]);
  assert.deepEqual(w.audit.at(-1)?.data, { action: 'kiosk.unpair', userId: 'kacab-pusat', branchId: PUSAT, entity: 'KioskDevice', entityId: 'dev-pusat', data: { deviceId: 'dev-pusat', deviceName: 'Kiosk Pusat' } });
  // sesi staf perangkat yang dilepas ikut hangus
  const { token } = await w.svc.login('tok-jb', PINS.kacab);
  await w.svc.unpair('tok-jb', PINS.admin);
  await assert.rejects(w.svc.orders('tok-jb', token), UnauthorizedException);
});

test('rute panel staf publik (pakai token kiosk + sesi PIN), bukan sesi login back office', () => {
  assert.equal(Reflect.getMetadata(IS_PUBLIC, KioskStaffController), true);
  assert.equal(Reflect.getMetadata('path', KioskStaffController), 'kiosk/staff');
});

// ---------- PIN Saya ----------
async function authWorld(rule: { allowedRoles: Role[]; isActive: boolean } | null) {
  const pw = await hash('sandi-benar', ARGON2_OPTIONS);
  const updates: unknown[] = [];
  const others = [{ id: 'kacab-jb', role: 'KEPALA_CABANG' as Role, allBranches: false, isActive: true, pinHash: await hash('1111', ARGON2_OPTIONS), branches: [{ branchId: JB }] }];
  const prisma = {
    user: {
      findUniqueOrThrow: async () => ({ passwordHash: pw, pinHash: null }),
      findMany: async () => others,
      update: async (a: unknown) => { updates.push(a); return a; },
    },
    actionPermission: { findUnique: async () => rule },
  };
  return { ctl: new AuthController({} as never, prisma as never), updates };
}
const kasirJb = { id: 'kasir-jb', role: 'KASIR' as Role, allBranches: false, branchIds: [JB], isActive: true } as never;

test('PIN Saya: Kasir tanpa izin ditolak; dengan izin bisa; PIN rekan satu cabang ditolak', async () => {
  const tanpa = await authWorld(KC_ONLY);
  await assert.rejects(tanpa.ctl.setPin(kasirJb, { currentPassword: 'sandi-benar', pin: '4444' }), ForbiddenException);
  assert.deepEqual(await tanpa.ctl.hasPin(kasirJb), { hasPin: false, canSetPin: false });

  const dengan = await authWorld({ allowedRoles: ['KEPALA_CABANG', 'KASIR'], isActive: true });
  assert.deepEqual(await dengan.ctl.hasPin(kasirJb), { hasPin: false, canSetPin: true });
  await assert.rejects(dengan.ctl.setPin(kasirJb, { currentPassword: 'sandi-benar', pin: '1111' }), /sudah dipakai karyawan lain/);
  assert.deepEqual(await dengan.ctl.setPin(kasirJb, { currentPassword: 'sandi-benar', pin: '4444' }), { ok: true, hasPin: true });
  assert.equal(dengan.updates.length, 1);
  // PIN sama dengan karyawan cabang lain boleh (tidak pernah bertemu di kiosk yang sama)
  const pusat = { id: 'kasir-pusat', role: 'KASIR' as Role, allBranches: false, branchIds: [PUSAT], isActive: true } as never;
  assert.deepEqual(await dengan.ctl.setPin(pusat, { currentPassword: 'sandi-benar', pin: '1111' }), { ok: true, hasPin: true });
});
