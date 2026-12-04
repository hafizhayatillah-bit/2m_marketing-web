import { BadRequestException, Body, Controller, Get, Module, Param, Post, Query } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { z } from 'zod';
import { CurrentUser, RequireAction, Roles } from '../common/decorators';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { AuditService } from '../audit/audit.service';
import { StockService } from './stock.service';
import { StockSnapshotService, wib } from './snapshot.service';

const id = z.string().min(1);
const adjustSchema = z.object({ branchId: id, productId: id, delta: z.number().int().refine((n) => n !== 0, 'Selisih tidak boleh 0'), note: z.string().max(200).optional() });
const wasteSchema = z.object({ branchId: id, productId: id, qty: z.number().int().positive(), note: z.string().max(200).optional() });
const opnameSchema = z.object({ branchId: id, note: z.string().max(200).optional(), lines: z.array(z.object({ productId: id, counted: z.number().int().min(0) })).min(1).max(1000) });
const reserveSchema = z.object({ key: id.max(100), branchId: id, productId: id, qty: z.number().int().positive(), channel: z.enum(['KASIR', 'KIOSK', 'ECOMMERCE']) });

const batchSchema = z.object({ branchId: z.string().min(1), note: z.string().max(200).optional(), lines: z.array(z.object({ productId: z.string().min(1), delta: z.number().int(), reason: z.string().min(1).max(40) })).min(1).max(500) });
const mmSchema = z.object({ branchId: z.string().min(1), productId: z.string().min(1), min: z.number().int().min(0), max: z.number().int().min(0) }).refine((v) => v.max === 0 || v.max >= v.min, 'Maksimum harus ≥ minimum');
const relSchema = z.object({ group: z.string().min(3).max(120), reason: z.string().trim().min(1, 'Alasan wajib diisi').max(200) });

/**
 * WP-12: rute baca stok (berisi `modal`) hanya untuk Superadmin + Kepala Cabang, sama dengan menu Stok Cabang.
 * Tidak dipasang di level class karena Kasir tetap butuh `reserve` (izin `transactions.sell`) untuk berjualan.
 */
const ViewStock = () => Roles('SUPERADMIN', 'KEPALA_CABANG');

@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService, private readonly audit: AuditService, private readonly prisma: PrismaService, private readonly snap: StockSnapshotService) {}

  // ---- Histori stok harian (kunci nilai stok setiap cutoff) ----
  @ViewStock() @Get('snapshots/dates') async snapDates(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string) {
    const ids = await this.stock.scope(u, branchId);
    const all = await this.prisma.stockSnapshot.findMany({ where: { branchId: { in: ids } }, select: { date: true, lockedAt: true, auto: true }, orderBy: { date: 'desc' }, take: 4000 });
    const rows = [...new Map(all.map((r) => [r.date, r])).values()].slice(0, 400);
    return { cutoff: await this.snap.cutoff(), today: wib().date, rows };
  }
  /**
   * Stok per tanggal (posisi saat cutoff hari itu). Ada kunci harian → pakai kunci. Belum ada (tanggal sebelum fitur ini
   * aktif, atau server mati saat cutoff) → direkonstruksi dari mutasi stok: saldo terakhir sebelum cutoff, modal dari
   * riwayat perubahan modal (URM). Tertahan tidak bisa direkonstruksi sehingga 0.
   */
  @ViewStock() @Get('at') async stockAt(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Query('date') date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('Tanggal tidak valid');
    if (date > wib().date) throw new BadRequestException('Tanggal belum terjadi');
    const ids = await this.stock.scope(u, branchId);
    const parts = await Promise.all(ids.map((id) => this.stockAtOne(id, date)));
    const src = parts.every((p) => p.source === 'kunci') ? 'kunci' : parts.every((p) => p.source === 'rekonstruksi') ? 'rekonstruksi' : 'campuran';
    return { source: src, date, lockedAt: parts[0]?.lockedAt ?? new Date(`${date}T${await this.snap.cutoff()}:00+07:00`), rows: parts.length === 1 ? parts[0]!.rows : StockService.sum(parts.map((p) => p.rows)) };
  }

  /** Satu cabang: kunci harian bila ada, selain itu rekonstruksi dari mutasi + riwayat modal (URM). */
  private async stockAtOne(branchId: string, date: string) {
    const snap = await this.prisma.stockSnapshot.findUnique({ where: { date_branchId: { date, branchId } } });
    type Row = Awaited<ReturnType<StockService['list']>>[number];
    if (snap) return { source: 'kunci', lockedAt: snap.lockedAt, rows: snap.rows as unknown as Row[] };
    const cut = await this.snap.cutoff();
    const at = new Date(`${date}T${cut}:00+07:00`);
    const live = await this.stock.list(branchId);
    const ids = live.map((r) => r.id);
    const [moves, urm] = await Promise.all([
      this.prisma.stockMovement.findMany({ where: { branchId, productId: { in: ids }, createdAt: { lte: at } }, orderBy: { createdAt: 'desc' }, distinct: ['productId'], select: { productId: true, balanceAfter: true } }),
      this.prisma.urmEntry.findMany({ where: { branchId, productId: { in: ids } }, orderBy: { createdAt: 'asc' }, select: { productId: true, oldCost: true, newCost: true, createdAt: true } }),
    ]);
    const bal = new Map(moves.map((m) => [m.productId, m.balanceAfter]));
    const costAt = (pid: string, now: number) => {
      const es = urm.filter((e) => e.productId === pid);
      const before = es.filter((e) => e.createdAt <= at).pop();
      if (before) return before.newCost;
      const after = es.find((e) => e.createdAt > at);
      return after ? after.oldCost : now;
    };
    const rows: Row[] = live.map((r) => { const onHand = bal.get(r.id) ?? 0; return { ...r, onHand, reserved: 0, available: onHand, modal: costAt(r.id, r.modal) }; });
    return { source: 'rekonstruksi', lockedAt: at, rows };
  }

  @ViewStock() @Get('snapshots') async snapOne(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Query('date') date: string) {
    this.stock.assertBranch(u, branchId);
    const s = await this.prisma.stockSnapshot.findUnique({ where: { date_branchId: { date, branchId } } });
    if (!s) throw new BadRequestException(`Belum ada kunci stok untuk ${date}`);
    return s;
  }


  @RequireAction('stock.adjust') @Post('adjust-batch')
  async adjustBatch(@CurrentUser() u: SessionUser, @Body(new ZodPipe(batchSchema)) b: z.infer<typeof batchSchema>) {
    this.stock.assertBranch(u, b.branchId);
    const r = await this.stock.adjustBatch({ ...b, userId: u.id });
    await this.audit.log({ action: 'stock.adjust', userId: u.id, branchId: b.branchId, entity: 'Adjustment', entityId: r.no, data: { lines: b.lines.length } });
    return r;
  }
  @RequireAction('stock.adjust') @Post('movements/:id/reverse')
  async reverse(@CurrentUser() u: SessionUser, @Param('id') mid: string) {
    const r = await this.stock.reverse(mid, u.id);
    await this.audit.log({ action: 'stock.adjust.reverse', userId: u.id, branchId: r.branchId, entity: 'StockMovement', entityId: mid });
    return r;
  }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Post('minmax')
  async minmax(@CurrentUser() u: SessionUser, @Body(new ZodPipe(mmSchema)) b: z.infer<typeof mmSchema>) {
    this.stock.assertBranch(u, b.branchId);
    return this.prisma.stockBalance.upsert({ where: { branchId_productId: { branchId: b.branchId, productId: b.productId } }, create: { branchId: b.branchId, productId: b.productId, minLevel: b.min, maxLevel: b.max }, update: { minLevel: b.min, maxLevel: b.max } });
  }
  /** Rata-rata jual harian 30 hari (satuan dasar) untuk saran min/max. */
  @ViewStock() @Get('avg-daily') async avgDaily(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Query('productId') productId: string) {
    this.stock.assertBranch(u, branchId);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const r = await this.prisma.stockMovement.aggregate({ where: { branchId, productId, type: 'PENJUALAN', createdAt: { gte: since } }, _sum: { qty: true } });
    const avg = Math.abs(r._sum.qty ?? 0) / 30;
    return { avg, min: Math.ceil(avg * 7), max: Math.ceil(avg * 21) };
  }

  /** Stok Tertahan: kunci stok dari Kasir (draft), Kiosk & E-commerce, dikelompokkan per checkout. */
  @ViewStock() @Get('reservations') async reservations(@CurrentUser() u: SessionUser, @Query('branchId') branchId?: string, @Query('all') all?: string) {
    const ids = branchId ? [branchId] : u.allBranches ? undefined : u.branchIds;
    if (branchId) this.stock.assertBranch(u, branchId);
    const rows = await this.prisma.stockReservation.findMany({ where: { ...(ids ? { branchId: { in: ids } } : {}), ...(all === '1' ? {} : { status: 'HELD' }) }, orderBy: { createdAt: 'desc' }, take: 500 });
    const prods = new Map((await this.prisma.product.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.productId))] } }, select: { id: true, name: true, baseUnit: true } })).map((p) => [p.id, p]));
    const groups = new Map<string, { group: string; channel: string; branchId: string; createdAt: Date; expiresAt: Date; status: string; note: string | null; items: { name: string; qty: number; unit: string }[] }>();
    for (const r of rows) {
      const g = r.key.replace(/:\d+$/, '');
      const e = groups.get(g) ?? { group: g, channel: r.channel, branchId: r.branchId, createdAt: r.createdAt, expiresAt: r.expiresAt, status: r.status, note: r.note, items: [] };
      const p = prods.get(r.productId);
      e.items.push({ name: p?.name ?? r.productId, qty: r.qty, unit: p?.baseUnit ?? '' });
      groups.set(g, e);
    }
    // Kode checkout yang mudah dibaca: nomor pesanan / nomor draft.
    const list = [...groups.values()];
    const ordKeys = list.filter((x) => x.group.startsWith('ord:')).map((x) => x.group.slice(4));
    const orders = new Map((await this.prisma.order.findMany({ where: { clientKey: { in: ordKeys } }, select: { clientKey: true, number: true, status: true } })).map((o) => [o.clientKey, o]));
    return list.map((x) => {
      const o = x.group.startsWith('ord:') ? orders.get(x.group.slice(4)) : undefined;
      const code = o?.number ?? (x.group.startsWith('held:') ? x.group.slice(5) : x.group);
      const status = x.status === 'HELD' ? 'TERTAHAN' : x.status === 'COMMITTED' ? 'TERJUAL' : x.note ? 'DILEPAS' : o?.status === 'BATAL' ? 'DIBATALKAN' : 'KEDALUWARSA';
      return { ...x, code, status };
    });
  }

  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Post('reservations/release')
  async releaseGroup(@CurrentUser() u: SessionUser, @Body(new ZodPipe(relSchema)) b: z.infer<typeof relSchema>) {
    const rows = await this.prisma.stockReservation.findMany({ where: { key: { startsWith: `${b.group}:` }, status: 'HELD' } });
    if (!rows.length) throw new BadRequestException('Kunci sudah tidak aktif');
    this.stock.assertBranch(u, rows[0]!.branchId);
    for (const r of rows) { await this.stock.release(r.key); await this.prisma.stockReservation.update({ where: { key: r.key }, data: { note: b.reason } }); }
    // Ikut batalkan sumbernya: pesanan kiosk/online atau draft kasir.
    if (b.group.startsWith('ord:')) await this.prisma.order.updateMany({ where: { clientKey: b.group.slice(4), status: 'MENUNGGU_BAYAR' }, data: { status: 'BATAL', note: `Dilepas manual: ${b.reason}` } });
    if (b.group.startsWith('held:')) await this.prisma.heldSale.deleteMany({ where: { number: b.group.slice(5) } });
    await this.audit.log({ action: 'stock.release', userId: u.id, branchId: rows[0]!.branchId, entity: 'StockReservation', entityId: b.group, data: { reason: b.reason } });
    return { ok: true };
  }

  @ViewStock() @Get() async list(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Query('q') q?: string) {
    return this.stock.listMany(await this.stock.scope(u, branchId), q);
  }
  @ViewStock() @Get('history') async history(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Query('productId') productId?: string) {
    const ids = await this.stock.scope(u, branchId);
    return this.stock.history(ids.length === 1 ? ids[0]! : ids, productId);
  }

  @RequireAction('stock.adjust') @Post('adjust')
  async adjust(@CurrentUser() u: SessionUser, @Body(new ZodPipe(adjustSchema)) b: z.infer<typeof adjustSchema>) {
    const r = await this.stock.adjust({ ...b, userId: u.id });
    await this.audit.log({ action: 'stock.adjust', userId: u.id, branchId: b.branchId, entity: 'Product', entityId: b.productId, data: { delta: b.delta } });
    return r;
  }
  @RequireAction('stock.adjust') @Post('waste')
  waste(@CurrentUser() u: SessionUser, @Body(new ZodPipe(wasteSchema)) b: z.infer<typeof wasteSchema>) { return this.stock.waste({ ...b, userId: u.id }); }

  @RequireAction('stock.adjust') @Post('opname')
  async opname(@CurrentUser() u: SessionUser, @Body(new ZodPipe(opnameSchema)) b: z.infer<typeof opnameSchema>) {
    const r = await this.stock.opname(b.branchId, b.lines, u.id, b.note);
    await this.audit.log({ action: 'stock.opname', userId: u.id, branchId: b.branchId, data: { lines: b.lines.length } });
    return r;
  }

  @RequireAction('transactions.sell') @Post('reserve')
  reserve(@CurrentUser() u: SessionUser, @Body(new ZodPipe(reserveSchema)) b: z.infer<typeof reserveSchema>) {
    this.stock.assertBranch(u, b.branchId);
    return this.stock.reserve(b);
  }
  @RequireAction('transactions.sell') @Post('reserve/:key/commit')
  commit(@CurrentUser() u: SessionUser, @Param('key') key: string) { return this.stock.commit(key, u.id); }
  @RequireAction('transactions.sell') @Post('reserve/:key/release')
  release(@Param('key') key: string) { return this.stock.release(key); }
}

@Module({ controllers: [StockController], providers: [StockService, StockSnapshotService], exports: [StockService] })
export class StockModule {}
