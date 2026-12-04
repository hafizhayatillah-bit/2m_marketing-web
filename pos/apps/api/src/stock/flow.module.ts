import { BadRequestException, Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { canAccessBranch, visibleBranchIds } from '../common/access';
import { CurrentUser, RequireAction, Roles } from '../common/decorators';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { PrismaService } from '../prisma/prisma.service';
import { StockModule } from './stock.module';
import { StockService } from './stock.service';
import { canCount, canTransfer, receiveCheck, type CountStatus, type TransferStatus } from './flow-rules';

const id = z.string().min(1);
const countLines = z.array(z.object({ productId: id, system: z.number().int().optional(), counted: z.number().int().min(0).nullable() })).min(1).max(5000);
const countSchema = z.object({ branchId: id, categoryId: z.string().optional(), note: z.string().max(200).optional() });
const countEdit = z.object({ note: z.string().max(200).optional(), lines: countLines.optional() });
const trfSchema = z.object({ from: id, to: id, note: z.string().max(200).optional(), lines: z.array(z.object({ productId: id, qty: z.number().int().positive() })).min(1).max(200) });
const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Alasan wajib diisi').max(300) });
const recvSchema = z.object({ items: z.array(z.object({ lineId: id, qty: z.number().int().min(0) })).min(1) });

@Controller('stock-flow')
export class FlowController {
  constructor(private readonly prisma: PrismaService, private readonly stock: StockService) {}

  private guard(u: SessionUser, branchId: string) {
    if (!canAccessBranch(u, branchId)) throw new ForbiddenException('Tidak punya akses ke cabang ini');
  }
  private async names() {
    return new Map((await this.prisma.product.findMany({ select: { id: true, name: true, code: true } })).map((p) => [p.id, p]));
  }

  // ---- Overview: matriks stok tersedia per cabang ----
  // WP-12: sama dengan menu "Overview Produk" (Stok Cabang): Superadmin + Kepala Cabang.
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Get('overview')
  async overview(@CurrentUser() u: SessionUser, @Query('q') q?: string) {
    const ids = visibleBranchIds(u);
    const branches = await this.prisma.branch.findMany({ where: { isActive: true, ...(ids ? { id: { in: ids } } : {}) }, select: { id: true, code: true, name: true }, orderBy: { code: 'asc' } });
    const products = await this.prisma.product.findMany({ where: { isActive: true, ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { code: { contains: q } }] } : {}) }, select: { id: true, code: true, name: true, baseUnit: true, subCategory: { select: { categoryId: true } } }, orderBy: { name: 'asc' }, take: 200 });
    const bals = await this.prisma.stockBalance.findMany({ where: { branchId: { in: branches.map((b) => b.id) }, productId: { in: products.map((p) => p.id) } } });
    const m = new Map(bals.map((b) => [`${b.branchId}|${b.productId}`, b]));
    return {
      branches,
      rows: products.map(({ subCategory, ...p }) => ({ ...p, categoryId: subCategory?.categoryId ?? null, per: Object.fromEntries(branches.map((b) => { const x = m.get(`${b.id}|${p.id}`); return [b.id, { onHand: x?.onHand ?? 0, reserved: x?.reserved ?? 0, min: x?.minLevel ?? 0, available: (x?.onHand ?? 0) - (x?.reserved ?? 0) }]; })) })),
    };
  }

  // ---- Opname ----
  @Get('counts') async counts(@CurrentUser() u: SessionUser, @Query('branchId') branchId?: string) {
    if (branchId) this.guard(u, branchId);
    const ids = branchId ? [branchId] : visibleBranchIds(u);
    const list = await this.prisma.stockCount.findMany({ where: ids ? { branchId: { in: ids } } : {}, orderBy: { createdAt: 'desc' }, take: 100 });
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: [...new Set(list.map((c) => c.createdById))] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    return list.map(({ lines, ...c }) => { const ls = lines as { counted: number | null }[]; return { ...c, createdBy: users.get(c.createdById) ?? '-', items: ls.length, counted: ls.filter((l) => l.counted !== null).length }; });
  }
  @Get('counts/:id')
  async count(@CurrentUser() u: SessionUser, @Param('id') cid: string) {
    const c = await this.prisma.stockCount.findUnique({ where: { id: cid } });
    if (!c) throw new NotFoundException('Opname tidak ditemukan');
    this.guard(u, c.branchId);
    const lines = c.lines as { productId: string; system?: number; counted: number | null }[];
    const info = new Map((await this.prisma.product.findMany({ where: { id: { in: lines.map((l) => l.productId) } }, select: { id: true, name: true, code: true, baseUnit: true, barcode: true, units: { select: { conversion: true, costPrice: true, barcode: true } } } })).map((p) => [p.id, p]));
    // Selisih = hitung fisik − potret sistem saat mulai. Kasir tidak melihat angka sistem (hitung buta), dan sejak WP-12
    // juga tidak menerima modal.
    const rows = lines.map((l) => { const p = info.get(l.productId); const modal = u.role === 'KASIR' ? undefined : p?.units.find((x) => x.conversion === 1)?.costPrice ?? 0; const delta = l.counted === null ? null : l.counted - (l.system ?? 0);
      return { productId: l.productId, name: p?.name, code: p?.code, baseUnit: p?.baseUnit, barcodes: [p?.barcode, p?.code, ...(p?.units.map((x) => x.barcode) ?? [])].filter(Boolean), modal, system: u.role === 'KASIR' ? undefined : l.system ?? 0, counted: l.counted, delta: u.role === 'KASIR' ? undefined : delta }; });
    return { ...c, rows };
  }
  @RequireAction('stock.count') @Post('counts')
  async create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(countSchema)) b: z.infer<typeof countSchema>) {
    this.guard(u, b.branchId);
    // Potret stok sistem saat mulai (penjualan selama menghitung tetap boleh).
    const prods = await this.prisma.product.findMany({ where: { isActive: true, ...(b.categoryId ? { subCategory: { categoryId: b.categoryId } } : {}) }, select: { id: true }, orderBy: { name: 'asc' } });
    const bals = new Map((await this.prisma.stockBalance.findMany({ where: { branchId: b.branchId, productId: { in: prods.map((p) => p.id) } } })).map((x) => [x.productId, x.onHand]));
    const ym = new Date().toISOString().slice(0, 7).replace('-', '');
    const n = await this.prisma.stockCount.count({ where: { number: { startsWith: `OPN-${ym}-` } } });
    return this.prisma.stockCount.create({ data: { number: `OPN-${ym}-${String(n + 1).padStart(3, '0')}`, branchId: b.branchId, categoryId: b.categoryId, note: b.note, lines: prods.map((p) => ({ productId: p.id, system: bals.get(p.id) ?? 0, counted: null })), createdById: u.id } });
  }
  @RequireAction('stock.count') @Post('counts/:id/delete')
  async delCount(@CurrentUser() u: SessionUser, @Param('id') cid: string) {
    const c = await this.prisma.stockCount.findUnique({ where: { id: cid } });
    if (!c) throw new NotFoundException('Opname tidak ditemukan');
    this.guard(u, c.branchId);
    if (c.status !== 'DRAFT') throw new BadRequestException('Hanya opname berjalan yang bisa dihapus');
    await this.prisma.stockCount.delete({ where: { id: cid } });
    return { ok: true };
  }
  @RequireAction('stock.count') @Patch('counts/:id')
  async edit(@CurrentUser() u: SessionUser, @Param('id') cid: string, @Body(new ZodPipe(countEdit)) b: z.infer<typeof countEdit>) {
    const c = await this.prisma.stockCount.findUnique({ where: { id: cid } });
    if (!c) throw new NotFoundException('Opname tidak ditemukan');
    this.guard(u, c.branchId);
    if (c.status !== 'DRAFT') throw new BadRequestException('Hanya draft yang bisa diubah');
    return this.prisma.stockCount.update({ where: { id: cid }, data: { ...(b.note !== undefined ? { note: b.note } : {}), ...(b.lines ? { lines: b.lines } : {}) } });
  }
  @RequireAction('stock.count') @Post('counts/:id/submit')
  async submit(@CurrentUser() u: SessionUser, @Param('id') cid: string) { return this.moveCount(u, cid, 'DIKIRIM'); }
  @RequireAction('stock.adjust') @Post('counts/:id/reject')
  async rejectCount(@CurrentUser() u: SessionUser, @Param('id') cid: string) {
    // "Kembalikan untuk dihitung ulang": kembali ke status berjalan.
    const c = await this.prisma.stockCount.findUnique({ where: { id: cid } });
    if (!c || c.status !== 'DIKIRIM') throw new BadRequestException('Hanya opname yang menunggu finalisasi');
    return this.prisma.stockCount.update({ where: { id: cid }, data: { status: 'DRAFT' } });
  }
  private async moveCount(u: SessionUser, cid: string, to: CountStatus) {
    const c = await this.prisma.stockCount.findUnique({ where: { id: cid } });
    if (!c) throw new NotFoundException('Opname tidak ditemukan');
    this.guard(u, c.branchId);
    if (!canCount(c.status as CountStatus, to)) throw new BadRequestException(`Opname ${c.status} tidak bisa menjadi ${to}`);
    return this.prisma.stockCount.update({ where: { id: cid }, data: { status: to } });
  }
  /** Finalisasi (Superadmin): stok disesuaikan ke hasil hitung. */
  @RequireAction('stock.adjust') @Post('counts/:id/finalize')
  async finalize(@CurrentUser() u: SessionUser, @Param('id') cid: string) {
    const c = await this.prisma.stockCount.findUnique({ where: { id: cid } });
    if (!c) throw new NotFoundException('Opname tidak ditemukan');
    if (!canCount(c.status as CountStatus, 'FINAL')) throw new BadRequestException('Hanya opname yang sudah dikirim yang bisa difinalisasi');
    const lines = (c.lines as { productId: string; system?: number; counted: number | null }[]).filter((l) => l.counted !== null && l.counted !== (l.system ?? 0));
    const r = lines.length ? await this.stock.adjustBatch({ branchId: c.branchId, lines: lines.map((l) => ({ productId: l.productId, delta: (l.counted as number) - (l.system ?? 0), reason: 'Stok opname' })), note: c.number ?? `Opname ${c.id}`, userId: u.id }) : { no: null };
    await this.prisma.stockCount.update({ where: { id: cid }, data: { status: 'FINAL', finalizedById: u.id, note: r.no ? `${c.note ? `${c.note} · ` : ''}${r.no}` : c.note } });
    return { changed: lines.length, adj: r.no };
  }

  // ---- Transfer stok ----
  @Get('transfers')
  async transfers(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string) {
    const ids = branchId ? [branchId] : visibleBranchIds(u);
    if (branchId) this.guard(u, branchId);
    const list = await this.prisma.stockTransfer.findMany({ where: ids ? { OR: [{ fromBranchId: { in: ids } }, { toBranchId: { in: ids } }] } : {}, include: { lines: true }, orderBy: { createdAt: 'desc' }, take: 150 });
    const pid = [...new Set(list.flatMap((t) => t.lines.map((l) => l.productId)))];
    const info = new Map((await this.prisma.product.findMany({ where: { id: { in: pid } }, select: { id: true, name: true, baseUnit: true, units: { select: { conversion: true, costPrice: true } } } })).map((p) => [p.id, p]));
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: [...new Set(list.map((t) => t.createdById))] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    return list.map((t) => ({ ...t, createdBy: users.get(t.createdById) ?? '-', lines: t.lines.map((l) => { const p = info.get(l.productId); const modal = p?.units.find((x) => x.conversion === 1)?.costPrice ?? 0; return { ...l, name: p?.name ?? l.productId, baseUnit: p?.baseUnit ?? '', modal }; }) }));
  }
  @RequireAction('stock.transfer') @Post('transfers')
  async createTransfer(@CurrentUser() u: SessionUser, @Body(new ZodPipe(trfSchema)) b: z.infer<typeof trfSchema>) {
    this.guard(u, b.to);
    if (b.from === b.to) throw new BadRequestException('Cabang asal dan tujuan harus berbeda');
    const ym = new Date().toISOString().slice(0, 7).replace('-', '');
    const n = await this.prisma.stockTransfer.count({ where: { number: { startsWith: `TRF-${ym}-` } } });
    return this.prisma.stockTransfer.create({ data: { number: `TRF-${ym}-${String(n + 1).padStart(4, '0')}`, fromBranchId: b.from, toBranchId: b.to, note: b.note, createdById: u.id, lines: { create: b.lines } }, include: { lines: true } });
  }
  private async trf(tid: string) {
    const t = await this.prisma.stockTransfer.findUnique({ where: { id: tid }, include: { lines: true } });
    if (!t) throw new NotFoundException('Transfer tidak ditemukan');
    return t;
  }
  private step(t: { status: string }, to: TransferStatus) {
    if (!canTransfer(t.status as TransferStatus, to)) throw new BadRequestException(`Transfer ${t.status} tidak bisa menjadi ${to}`);
  }
  @Roles('SUPERADMIN') @Post('transfers/:id/approve')
  async approve(@CurrentUser() u: SessionUser, @Param('id') tid: string) {
    // Disetujui Superadmin = stok asal langsung berkurang (status Dikirim), sesuai alur preview.
    const t = await this.trf(tid); this.step(t, 'DISETUJUI');
    return this.prisma.$transaction(async (tx) => {
      for (const l of t.lines) await this.stock.move(tx, { branchId: t.fromBranchId, productId: l.productId, delta: -l.qty, type: 'TRANSFER_KELUAR', refType: 'transfer', refId: t.number, userId: u.id });
      return tx.stockTransfer.update({ where: { id: tid }, data: { status: 'DIKIRIM' } });
    });
  }
  @RequireAction('stock.transfer') @Patch('transfers/:id')
  async editTrf(@CurrentUser() u: SessionUser, @Param('id') tid: string, @Body(new ZodPipe(trfSchema)) b: z.infer<typeof trfSchema>) {
    const t = await this.trf(tid); this.guard(u, t.toBranchId);
    if (t.status !== 'DIAJUKAN') throw new BadRequestException('Hanya transfer yang menunggu persetujuan yang bisa diubah');
    if (b.from === b.to) throw new BadRequestException('Cabang asal dan tujuan harus berbeda');
    await this.prisma.stockTransferLine.deleteMany({ where: { transferId: tid } });
    return this.prisma.stockTransfer.update({ where: { id: tid }, data: { fromBranchId: b.from, toBranchId: b.to, note: b.note, lines: { create: b.lines } } });
  }
  @Roles('SUPERADMIN') @Post('transfers/:id/reject')
  async rejectTrf(@Param('id') tid: string, @Body(new ZodPipe(reasonSchema)) b: z.infer<typeof reasonSchema>) { const t = await this.trf(tid); this.step(t, 'DITOLAK'); return this.prisma.stockTransfer.update({ where: { id: tid }, data: { status: 'DITOLAK', rejectReason: b.reason } }); }
  @RequireAction('stock.transfer') @Post('transfers/:id/cancel')
  async cancel(@CurrentUser() u: SessionUser, @Param('id') tid: string) { const t = await this.trf(tid); this.guard(u, t.toBranchId); this.step(t, 'DIBATALKAN'); return this.prisma.stockTransfer.update({ where: { id: tid }, data: { status: 'DIBATALKAN' } }); }

  /** Kirim (cabang asal): stok asal berkurang. */
  @RequireAction('stock.transfer') @Post('transfers/:id/send')
  async send(@CurrentUser() u: SessionUser, @Param('id') tid: string) {
    const t = await this.trf(tid);
    this.guard(u, t.fromBranchId);
    this.step(t, 'DIKIRIM');
    return this.prisma.$transaction(async (tx) => {
      for (const l of t.lines) await this.stock.move(tx, { branchId: t.fromBranchId, productId: l.productId, delta: -l.qty, type: 'TRANSFER_KELUAR', refType: 'transfer', refId: t.number, userId: u.id });
      return tx.stockTransfer.update({ where: { id: tid }, data: { status: 'DIKIRIM' } });
    });
  }
  /** Terima (cabang tujuan): stok tujuan bertambah sebesar yang diterima; susut dicatat sebagai pengeluaran. */
  @RequireAction('stock.transfer') @Post('transfers/:id/receive')
  async receive(@CurrentUser() u: SessionUser, @Param('id') tid: string, @Body(new ZodPipe(recvSchema)) b: z.infer<typeof recvSchema>) {
    const t = await this.trf(tid);
    this.guard(u, t.toBranchId);
    this.step(t, 'DITERIMA');
    return this.prisma.$transaction(async (tx) => {
      for (const l of t.lines) {
        const qty = b.items.find((i) => i.lineId === l.id)?.qty ?? l.qty;
        const chk = receiveCheck(l.qty, qty);
        if (!chk.ok) throw new BadRequestException(chk.message);
        if (qty > 0) await this.stock.move(tx, { branchId: t.toBranchId, productId: l.productId, delta: qty, type: 'TRANSFER_MASUK', refType: 'transfer', refId: t.number, userId: u.id });
        await tx.stockTransferLine.update({ where: { id: l.id }, data: { receivedQty: qty } });
        if (chk.shortage > 0) {
          const base = await tx.productUnit.findFirst({ where: { productId: l.productId, conversion: 1 } });
          const amount = chk.shortage * (base?.costPrice ?? 0);
          if (amount > 0) await tx.expense.create({ data: { branchId: t.fromBranchId, category: 'Stok Tidak Layak Jual', amount, date: new Date(), note: `Susut transfer ${t.number}`, source: 'STOK_TIDAK_LAYAK', refId: t.id, userId: u.id } });
        }
      }
      return tx.stockTransfer.update({ where: { id: tid }, data: { status: 'DITERIMA' } });
    });
  }
}

@Module({ imports: [StockModule], controllers: [FlowController] })
export class FlowModule {}
