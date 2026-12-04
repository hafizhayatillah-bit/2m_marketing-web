import { BadRequestException, Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, RequireAction } from '../common/decorators';
import { canAccessBranch } from '../common/access';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { PrismaService } from '../prisma/prisma.service';
import { aging } from '../purchase/po-rules';

const id = z.string().min(1);
const expenseSchema = z.object({ branchId: id, category: z.string().trim().min(1).max(80), amount: z.number().int().positive(), date: z.coerce.date(), note: z.string().max(300).optional(), fund: z.enum(['kas', 'bank']).optional(), receipt: z.string().max(4_200_000).regex(/^data:(image\/(png|jpe?g|webp)|application\/pdf);base64,/, 'Bukti harus gambar (JPG/PNG/WebP) atau PDF').nullable().optional() });
const paySchema = z.object({ customerId: id, branchId: id, amount: z.number().int().positive(), paidAt: z.coerce.date(), method: z.enum(['TUNAI', 'QRIS', 'TRANSFER']).default('TUNAI'), note: z.string().max(200).optional() });
const payInvSchema = z.object({ ref: z.string().optional(), customerId: z.string().optional(), amount: z.number().int().positive(), paidAt: z.coerce.date(), method: z.enum(['TUNAI', 'QRIS', 'TRANSFER']).default('TUNAI'), note: z.string().max(200).optional() }).refine((v) => v.ref || v.customerId, 'Pilih invoice atau pelanggan');
const manualSchema = z.object({ branchId: z.string().min(1), customerId: z.string().min(1), amount: z.number().int().positive(), date: z.coerce.date(), dueDate: z.coerce.date() });
const customerSchema = z.object({ name: z.string().trim().min(1).max(120), phone: z.string().trim().regex(/^\d{8,15}$/, 'Nomor HP 8-15 digit').optional(), category: z.enum(['KONSUMEN', 'WARUNG', 'REKAN']), address: z.string().trim().max(300).optional().nullable(), creditLimit: z.number().int().min(0).default(0), dueDays: z.number().int().min(0).max(365).default(0) });

@Controller('finance')
export class FinanceController {
  constructor(private readonly prisma: PrismaService) {}

  private guard(u: SessionUser, branchId: string) {
    if (!canAccessBranch(u, branchId)) throw new ForbiddenException('Tidak punya akses ke cabang ini');
  }

  // ---- Pengeluaran ----
  @Get('expenses') async expenses(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Query('from') from?: string, @Query('to') to?: string) {
    this.guard(u, branchId);
    return this.prisma.expense.findMany({ where: { branchId, voided: false, date: { gte: from ? new Date(from) : new Date(0), lte: to ? new Date(to) : new Date('2999-01-01') } }, orderBy: { date: 'desc' }, take: 500 });
  }
  @RequireAction('finance.expense') @Post('expenses')
  addExpense(@CurrentUser() u: SessionUser, @Body(new ZodPipe(expenseSchema)) b: z.infer<typeof expenseSchema>) {
    this.guard(u, b.branchId);
    if (b.date > new Date()) throw new BadRequestException('Tanggal tidak boleh di masa depan');
    const { fund, ...rest } = b;
    return this.prisma.expense.create({ data: { ...rest, refId: fund ?? 'kas', userId: u.id } });
  }
  /** Hapus = void. Entri otomatis (stok tidak layak, kas keluar) tidak bisa di-void dari sini. */
  @RequireAction('finance.expense') @Post('expenses/:id/void')
  async voidExpense(@CurrentUser() u: SessionUser, @Param('id') eid: string) {
    const e = await this.prisma.expense.findUnique({ where: { id: eid } });
    if (!e) throw new NotFoundException('Pengeluaran tidak ditemukan');
    this.guard(u, e.branchId);
    if (e.source !== 'MANUAL') throw new BadRequestException('Pengeluaran otomatis tidak bisa dihapus manual');
    return this.prisma.expense.update({ where: { id: eid }, data: { voided: true } });
  }

  /** Data Pengeluaran: manual + otomatis (stok tidak layak) + kas keluar laci kasir, lintas cabang yang boleh dilihat. */
  @Get('expenses-all') async expensesAll(@CurrentUser() u: SessionUser, @Query('from') from?: string, @Query('to') to?: string, @Query('branchId') branchId?: string) {
    if (branchId) this.guard(u, branchId);
    const ids = branchId ? [branchId] : u.allBranches ? undefined : u.branchIds;
    const range = { gte: from ? new Date(from) : new Date(0), lte: to ? new Date(to) : new Date('2999-01-01') };
    const [ex, withReceipt, cash] = await Promise.all([
      this.prisma.expense.findMany({ where: { ...(ids ? { branchId: { in: ids } } : {}), voided: false, date: range }, omit: { receipt: true }, orderBy: { date: 'desc' }, take: 2000 }),
      this.prisma.expense.findMany({ where: { ...(ids ? { branchId: { in: ids } } : {}), voided: false, date: range, receipt: { not: null } }, select: { id: true } }),
      this.prisma.cashMovement.findMany({ where: { type: 'KELUAR', createdAt: range, ...(ids ? { shift: { branchId: { in: ids } } } : {}) }, include: { shift: { select: { branchId: true, terminal: true, openedAt: true } } }, take: 2000 }),
    ]);
    const rset = new Set(withReceipt.map((x) => x.id));
    return [
      ...ex.map((e) => ({ id: e.id, date: e.date, branchId: e.branchId, category: e.category, note: e.note ?? '', amount: e.amount, source: e.source === 'MANUAL' ? (e.refId === 'bank' ? 'Rekening bank' : 'Brankas / kas toko') : 'Otomatis dari stok', manual: e.source === 'MANUAL', hasReceipt: rset.has(e.id) })),
      ...cash.map((m) => ({ id: `K${m.id}`, date: m.createdAt, branchId: m.shift.branchId, category: 'Kas keluar kasir', note: m.note ?? '', amount: m.amount, source: `Kas laci ${m.shift.terminal}`, manual: false, hasReceipt: false })),
    ].sort((a, b) => +new Date(b.date) - +new Date(a.date));
  }
  /** Bukti bayar / nota pengeluaran sebagai file (dibuka di tab baru). */
  @Get('expenses/:id/receipt') async receipt(@CurrentUser() u: SessionUser, @Param('id') eid: string, @Res() res: { status: (n: number) => { end: () => void }; setHeader: (k: string, v: string) => void; end: (b: Buffer) => void }) {
    const e = await this.prisma.expense.findUnique({ where: { id: eid }, select: { branchId: true, receipt: true } });
    if (!e) throw new NotFoundException('Pengeluaran tidak ditemukan');
    this.guard(u, e.branchId);
    const m = e.receipt?.match(/^data:([a-z/+.-]+);base64,(.+)$/);
    if (!m) return res.status(404).end();
    res.setHeader('Content-Type', m[1]!); res.setHeader('Content-Disposition', `inline; filename="nota-${eid}.${m[1]!.includes('pdf') ? 'pdf' : 'jpg'}"`); res.setHeader('Cache-Control', 'private, max-age=300');
    res.end(Buffer.from(m[2]!, 'base64'));
  }

  @RequireAction('finance.expense') @Patch('expenses/:id')
  async editExpense(@CurrentUser() u: SessionUser, @Param('id') eid: string, @Body(new ZodPipe(expenseSchema.partial())) b: Partial<z.infer<typeof expenseSchema>>) {
    const e = await this.prisma.expense.findUnique({ where: { id: eid } });
    if (!e) throw new NotFoundException('Pengeluaran tidak ditemukan');
    this.guard(u, e.branchId); if (b.branchId) this.guard(u, b.branchId);
    if (e.source !== 'MANUAL') throw new BadRequestException('Pengeluaran otomatis tidak bisa diubah');
    const { fund, ...rest } = b;
    return this.prisma.expense.update({ where: { id: eid }, data: { ...rest, ...(fund ? { refId: fund } : {}) } });
  }

  /** Ringkasan per konsumen: piutang berjalan, lewat tempo, jumlah transaksi, total belanja. */
  @Get('customers-stats') async customerStats(@CurrentUser() u: SessionUser) {
    const inv = await this.receivablesInv(u);
    const ids = u.allBranches ? undefined : u.branchIds;
    const g = await this.prisma.sale.groupBy({ by: ['customerId'], where: { customerId: { not: null }, status: 'SELESAI', ...(ids ? { branchId: { in: ids } } : {}) }, _count: { _all: true }, _sum: { total: true } });
    const out: Record<string, { piutang: number; overdue: boolean; trx: number; spent: number }> = {};
    const get = (k: string) => (out[k] ??= { piutang: 0, overdue: false, trx: 0, spent: 0 });
    const now = Date.now();
    for (const r of inv) if (r.outstanding > 0) { const o = get(r.customerId); o.piutang += r.outstanding; if (r.dueDate && +new Date(r.dueDate) < now) o.overdue = true; }
    for (const x of g) if (x.customerId) { const o = get(x.customerId); o.trx = x._count._all; o.spent = x._sum.total ?? 0; }
    return out;
  }
  @Get('customers/:id/detail') async customerDetail(@CurrentUser() u: SessionUser, @Param('id') cid: string) {
    const ids = u.allBranches ? undefined : u.branchIds;
    const [c, inv, sales] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: cid } }),
      this.receivablesInv(u),
      this.prisma.sale.findMany({ where: { customerId: cid, status: 'SELESAI', ...(ids ? { branchId: { in: ids } } : {}) }, orderBy: { createdAt: 'desc' }, take: 6, select: { id: true, invoiceNo: true, total: true, createdAt: true } }),
    ]);
    if (!c) throw new NotFoundException('Konsumen tidak ditemukan');
    return { ...c, receivables: inv.filter((r) => r.customerId === cid && r.outstanding > 0), sales };
  }
  @RequireAction('finance.receive_receivable') @Post('customers/:id/delete')
  async deleteCustomer(@Param('id') cid: string) {
    const used = (await this.prisma.sale.count({ where: { customerId: cid } })) + (await this.prisma.receivableManual.count({ where: { customerId: cid } }));
    if (used) { await this.prisma.customer.update({ where: { id: cid }, data: { isActive: false } }); return { archived: true }; }
    await this.prisma.customer.delete({ where: { id: cid } }); return { deleted: true };
  }

  // ---- Konsumen ----
  @Get('customers') customers(@Query('q') q?: string) {
    return this.prisma.customer.findMany({ where: { cabRefId: null, ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }] } : {}) }, orderBy: { name: 'asc' }, take: 300 });
  }
  @RequireAction('finance.receive_receivable') @Post('customers')
  addCustomer(@Body(new ZodPipe(customerSchema)) b: z.infer<typeof customerSchema>) {
    return this.prisma.customer.create({ data: b }).catch((e: { code?: string }) => { if (e.code === 'P2002') throw new BadRequestException('Nomor HP sudah terdaftar'); throw e; });
  }
  @RequireAction('finance.receive_receivable') @Patch('customers/:id')
  editCustomer(@Param('id') cid: string, @Body(new ZodPipe(customerSchema.partial().extend({ isActive: z.boolean().optional() }))) b: Partial<z.infer<typeof customerSchema>> & { isActive?: boolean }) {
    return this.prisma.customer.update({ where: { id: cid }, data: b });
  }

  // ---- Piutang ----
  /** Piutang per pelanggan = penjualan berpiutang - pembayaran. Umur dihitung dari jatuh tempo transaksi tertua yang belum lunas. */
  @Get('receivables') async receivables(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string) {
    this.guard(u, branchId);
    const sales = await this.prisma.sale.findMany({ where: { branchId, status: 'SELESAI', customerId: { not: null }, payments: { some: { method: 'PIUTANG' } } }, include: { payments: true }, orderBy: { createdAt: 'asc' } });
    const pays = await this.prisma.receivablePayment.findMany({ where: { branchId, voided: false } });
    const custs = await this.prisma.customer.findMany({ where: { id: { in: [...new Set(sales.map((s) => s.customerId!))] } } });
    const now = new Date();
    return custs.map((c) => {
      const mine = sales.filter((s) => s.customerId === c.id);
      const debt = mine.reduce((t, s) => t + s.payments.filter((p) => p.method === 'PIUTANG').reduce((a, p) => a + p.amount, 0), 0);
      const paid = pays.filter((p) => p.customerId === c.id).reduce((t, p) => t + p.amount, 0);
      // FIFO: pembayaran melunasi transaksi tertua dulu; sisa transaksi tertua menentukan umur.
      let left = paid, oldest: Date | null = null;
      for (const s of mine) {
        const d = s.payments.filter((p) => p.method === 'PIUTANG').reduce((a, p) => a + p.amount, 0);
        if (left >= d) { left -= d; continue; }
        oldest = new Date(s.createdAt.getTime() + c.dueDays * 86_400_000);
        break;
      }
      return { customerId: c.id, name: c.name, phone: c.phone, limit: c.creditLimit, debt, paid, outstanding: debt - paid, aging: debt - paid > 0 ? aging(oldest, now) : null };
    }).filter((r) => r.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding);
  }
  @RequireAction('finance.receive_receivable') @Post('receivables/pay')
  async receive(@CurrentUser() u: SessionUser, @Body(new ZodPipe(paySchema)) b: z.infer<typeof paySchema>) {
    this.guard(u, b.branchId);
    const rows = await this.receivables(u, b.branchId);
    const r = rows.find((x) => x.customerId === b.customerId);
    if (!r) throw new BadRequestException('Pelanggan tidak punya piutang');
    if (b.amount > r.outstanding) throw new BadRequestException('Nominal melebihi sisa piutang');
    const shift = b.method === 'TUNAI' ? await this.prisma.shift.findFirst({ where: { cashierId: u.id, branchId: b.branchId, status: 'OPEN' } }) : null;
    if (b.method === 'TUNAI' && !shift) throw new BadRequestException('Terima tunai butuh shift yang terbuka');
    return this.prisma.receivablePayment.create({ data: { ...b, shiftId: shift?.id, userId: u.id } });
  }
  /** Piutang per invoice (preview Data Piutang): invoice kasir bermetode Piutang + saldo lama. Pembayaran tanpa ref dibagi FIFO. */
  @Get('receivables-inv') async receivablesInv(@CurrentUser() u: SessionUser, @Query('branchId') branchId?: string) {
    if (branchId) this.guard(u, branchId);
    const ids = branchId ? [branchId] : u.allBranches ? undefined : u.branchIds;
    const bw = ids ? { branchId: { in: ids } } : {};
    const [sales, mans, pays] = await Promise.all([
      this.prisma.sale.findMany({ where: { ...bw, status: 'SELESAI', customerId: { not: null }, payments: { some: { method: 'PIUTANG' } } }, include: { payments: true }, orderBy: { createdAt: 'asc' } }),
      this.prisma.receivableManual.findMany({ where: bw, orderBy: { date: 'asc' } }),
      this.prisma.receivablePayment.findMany({ where: { ...bw, voided: false }, orderBy: { paidAt: 'asc' } }),
    ]);
    const custs = new Map((await this.prisma.customer.findMany({ where: { id: { in: [...new Set([...sales.map((x) => x.customerId!), ...mans.map((m) => m.customerId)])] } } })).map((c) => [c.id, c]));
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: [...new Set(pays.map((p) => p.userId))] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    type Inv = { ref: string; invoiceNo: string; manual: boolean; branchId: string; customerId: string; customer: string; phone: string | null; date: Date; dueDate: Date; amount: number; payments: { id: string; paidAt: Date; recordedAt: Date; method: string; note: string | null; amount: number; by: string }[] };
    const inv: Inv[] = [
      ...sales.map((x) => { const c = custs.get(x.customerId!); return { ref: `sale:${x.id}`, invoiceNo: x.invoiceNo, manual: false, branchId: x.branchId, customerId: x.customerId!, customer: c?.name ?? '-', phone: c?.phone ?? null, date: x.createdAt, dueDate: new Date(x.createdAt.getTime() + (c?.dueDays ?? 0) * 86_400_000), amount: x.payments.filter((p) => p.method === 'PIUTANG').reduce((a, p) => a + p.amount, 0), payments: [] }; }),
      ...mans.map((m) => { const c = custs.get(m.customerId); return { ref: `man:${m.id}`, invoiceNo: m.number, manual: true, branchId: m.branchId, customerId: m.customerId, customer: c?.name ?? '-', phone: c?.phone ?? null, date: m.date, dueDate: m.dueDate, amount: m.amount, payments: [] }; }),
    ].sort((a, b) => a.date.getTime() - b.date.getTime());
    const byRef = new Map(inv.map((i) => [i.ref, i]));
    const sisa = (i: Inv) => i.amount - i.payments.reduce((a, p) => a + p.amount, 0);
    for (const p of pays) {
      const row = { id: p.id, paidAt: p.paidAt, recordedAt: p.recordedAt, method: p.method, note: p.note, by: users.get(p.userId) ?? '-' };
      const t = p.ref ? byRef.get(p.ref) : undefined;
      if (t) { t.payments.push({ ...row, amount: p.amount }); continue; }
      let left = p.amount; // pembayaran lama tanpa ref: lunasi invoice tertua pelanggan dulu
      for (const i of inv.filter((x) => x.customerId === p.customerId && x.branchId === p.branchId)) { if (left <= 0) break; const s = sisa(i); if (s <= 0) continue; const take = Math.min(s, left); i.payments.push({ ...row, amount: take }); left -= take; }
    }
    return inv.map((i) => { const paid = i.payments.reduce((a, p) => a + p.amount, 0); return { ...i, paid, outstanding: i.amount - paid, paidOffAt: i.amount - paid <= 0 && i.payments.length ? i.payments[i.payments.length - 1]!.paidAt : null }; });
  }
  @RequireAction('finance.receive_receivable') @Post('receivables/pay-inv')
  async payInv(@CurrentUser() u: SessionUser, @Body(new ZodPipe(payInvSchema)) b: z.infer<typeof payInvSchema>) {
    const all = await this.receivablesInv(u);
    const targets = b.ref ? all.filter((i) => i.ref === b.ref) : all.filter((i) => i.customerId === b.customerId && i.outstanding > 0);
    const open = targets.reduce((a, i) => a + Math.max(0, i.outstanding), 0);
    if (!targets.length || open <= 0) throw new BadRequestException('Tidak ada sisa piutang');
    if (b.amount > open) throw new BadRequestException(`Jumlah maksimal ${open.toLocaleString('id-ID')}`);
    if (b.paidAt > new Date()) throw new BadRequestException('Tanggal bayar tidak boleh di masa depan');
    let left = b.amount, n = 0;
    for (const i of targets) {
      if (left <= 0) break; const take = Math.min(left, i.outstanding); if (take <= 0) continue;
      this.guard(u, i.branchId);
      const shift = b.method === 'TUNAI' ? await this.prisma.shift.findFirst({ where: { branchId: i.branchId, status: 'OPEN' }, orderBy: { openedAt: 'desc' } }) : null;
      await this.prisma.receivablePayment.create({ data: { branchId: i.branchId, customerId: i.customerId, amount: take, paidAt: b.paidAt, method: b.method, note: b.note, ref: i.ref, shiftId: shift?.id, userId: u.id } });
      left -= take; n++;
    }
    return { ok: true, invoices: n };
  }
  @RequireAction('finance.receive_receivable') @Post('receivables/manual')
  async addManual(@Body(new ZodPipe(manualSchema)) b: z.infer<typeof manualSchema>, @CurrentUser() u: SessionUser) {
    this.guard(u, b.branchId);
    if (b.dueDate < b.date) throw new BadRequestException('Jatuh tempo tidak boleh sebelum tanggal piutang');
    const n = await this.prisma.receivableManual.count();
    return this.prisma.receivableManual.create({ data: { ...b, number: `LAMA-${100 + n + 1}` } });
  }
  @RequireAction('finance.receive_receivable') @Patch('receivables/manual/:id')
  async editManual(@Param('id') mid: string, @Body(new ZodPipe(manualSchema)) b: z.infer<typeof manualSchema>, @CurrentUser() u: SessionUser) {
    this.guard(u, b.branchId);
    if (await this.prisma.receivablePayment.count({ where: { ref: `man:${mid}`, voided: false } })) throw new BadRequestException('Sudah ada pembayaran, tidak bisa diubah');
    return this.prisma.receivableManual.update({ where: { id: mid }, data: b });
  }
  @RequireAction('finance.receive_receivable') @Post('receivables/manual/:id/delete')
  async delManual(@Param('id') mid: string) {
    if (await this.prisma.receivablePayment.count({ where: { ref: `man:${mid}`, voided: false } })) throw new BadRequestException('Sudah ada pembayaran, tidak bisa dihapus');
    await this.prisma.receivableManual.delete({ where: { id: mid } });
    return { ok: true };
  }
  @RequireAction('finance.receive_receivable') @Post('receivables/payments/:id/void')
  async voidReceipt(@CurrentUser() u: SessionUser, @Param('id') pid: string) {
    const p = await this.prisma.receivablePayment.findUnique({ where: { id: pid } });
    if (!p || p.voided) throw new NotFoundException('Pembayaran tidak ditemukan');
    this.guard(u, p.branchId);
    return this.prisma.receivablePayment.update({ where: { id: pid }, data: { voided: true } });
  }
}

@Module({ controllers: [FinanceController] })
export class FinanceModule {}
