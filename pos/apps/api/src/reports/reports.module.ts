import { Controller, ForbiddenException, Get, Module, Query } from '@nestjs/common';
import { Roles } from '../common/decorators';
import { canAccessBranch, visibleBranchIds } from '../common/access';
import { CurrentUser } from '../common/decorators';
import type { SessionUser } from '../auth/session-user';
import { PrismaService } from '../prisma/prisma.service';
import { byDay, changePct, lowMargin, summarize, type SaleLite } from './profit-rules';

const toLite = (s: { customerId: string | null; tier: string; createdAt: Date; discount: number; status: string; lines: { qty: number; unitPrice: number; unitCost: number; returnedQty: number }[] }): SaleLite =>
  ({ tier: s.tier as SaleLite['tier'], createdAt: s.createdAt, discount: s.discount, status: s.status as SaleLite['status'], lines: s.lines });

// WP-12: laporan berisi modal/laba. Menu Laporan memang hanya untuk Superadmin + Kepala Cabang, tapi sebelumnya API-nya
// hanya memeriksa cabang, sehingga Kasir bisa memanggilnya langsung. Rute yang lebih ketat (adjustments) tetap menimpa ini.
@Roles('SUPERADMIN', 'KEPALA_CABANG')
@Controller('reports')
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  /** Cabang yang dihitung: satu cabang (dicek aksesnya) atau semua yang boleh dilihat user. */
  private async branches(u: SessionUser, branchId?: string): Promise<string[]> {
    if (branchId) {
      if (!canAccessBranch(u, branchId)) throw new ForbiddenException('Tidak punya akses ke cabang ini');
      return [branchId];
    }
    const ids = visibleBranchIds(u);
    if (ids) return ids;
    return (await this.prisma.branch.findMany({ select: { id: true } })).map((b) => b.id);
  }

  private async period(branchIds: string[], from: Date, to: Date) {
    const [sales, exp, urm] = await Promise.all([
      this.prisma.sale.findMany({ where: { branchId: { in: branchIds }, createdAt: { gte: from, lte: to } }, include: { lines: true } }),
      this.prisma.expense.aggregate({ where: { branchId: { in: branchIds }, voided: false, date: { gte: from, lte: to } }, _sum: { amount: true } }),
      this.prisma.urmEntry.aggregate({ where: { branchId: { in: branchIds }, createdAt: { gte: from, lte: to } }, _sum: { amount: true } }),
    ]);
    return { sales, summary: summarize(sales.map(toLite), exp._sum.amount ?? 0, urm._sum.amount ?? 0) };
  }

  /** Laporan laba: ringkasan dipisah Konsumen | Rekan | Total + per hari + per produk. */
  @Get('profit')
  async profit(@CurrentUser() u: SessionUser, @Query('from') from: string, @Query('to') to: string, @Query('branchId') branchId?: string, @Query('threshold') threshold?: string) {
    const ids = await this.branches(u, branchId);
    const { sales, summary } = await this.period(ids, new Date(from), new Date(to));
    const lite = sales.map(toLite);
    const per = new Map<string, { omzet: number; laba: number; qty: number }>();
    for (const s of sales) {
      if (s.status === 'VOID') continue;
      for (const l of s.lines) {
        const net = l.qty - l.returnedQty;
        const e = per.get(l.productId) ?? { omzet: 0, laba: 0, qty: 0 };
        e.omzet += net * l.unitPrice; e.laba += net * (l.unitPrice - l.unitCost); e.qty += net * l.conversion;
        per.set(l.productId, e);
      }
    }
    const prods = await this.prisma.product.findMany({ where: { id: { in: [...per.keys()] } }, select: { id: true, name: true, subCategory: { select: { category: { select: { name: true } } } } } });
    const rows = prods.map((p) => ({ name: p.name, ...per.get(p.id)! })).sort((a, b) => b.laba - a.laba);
    // Per kategori, per metode bayar, dan per invoice (untuk tab laporan).
    const cat = new Map<string, { omzet: number; laba: number; qty: number }>();
    for (const p of prods) {
      const k = p.subCategory?.category?.name ?? 'Tanpa kategori';
      const v = per.get(p.id)!;
      const e = cat.get(k) ?? { omzet: 0, laba: 0, qty: 0 };
      e.omzet += v.omzet; e.laba += v.laba; e.qty += v.qty;
      cat.set(k, e);
    }
    const pay = await this.prisma.salePayment.groupBy({ by: ['method'], where: { sale: { branchId: { in: ids }, status: 'SELESAI', createdAt: { gte: new Date(from), lte: new Date(to) } } }, _sum: { amount: true }, _count: true });
    const perInvoice = sales.map((x, i) => ({ invoiceNo: x.invoiceNo, at: x.createdAt, tier: x.tier, status: x.status, total: x.total, laba: summarize([lite[i]], 0, 0).total.labaKotor })).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 300);
    // Detail per produk: tiap baris jual (maks 1000 terbaru) untuk tab Detail Per Produk.
    const pname = new Map(prods.map((p) => [p.id, p.name]));
    const detail = sales.filter((x) => x.status !== 'VOID').sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).flatMap((x) => x.lines.map((l) => {
      const net = l.qty - l.returnedQty;
      return { invoiceNo: x.invoiceNo, at: x.createdAt, tier: x.tier, product: pname.get(l.productId) ?? l.productId, unit: l.unitName, qty: net, price: l.unitPrice, cost: l.unitCost, laba: net * (l.unitPrice - l.unitCost) };
    })).filter((d) => d.qty > 0).slice(0, 1000);
    return {
      detail,
      summary, perDay: byDay(lite), perProduct: rows, lowMargin: lowMargin(rows, Number(threshold ?? 10)),
      perCategory: [...cat.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.laba - a.laba),
      perMethod: pay.map((m) => ({ method: m.method, amount: m._sum.amount ?? 0, count: m._count })),
      perInvoice,
    };
  }

  /** Baris jual mentah untuk Laporan Laba (preview recs): per baris, retur dikurangi, void tidak dihitung. Ditambah pengeluaran & URM. */
  @Get('lines')
  async lines(@CurrentUser() u: SessionUser, @Query('from') from: string, @Query('to') to: string, @Query('branchId') branchId?: string) {
    const ids = await this.branches(u, branchId);
    const range = { gte: new Date(from), lte: new Date(to) };
    const [sales, exp, cash, urm] = await Promise.all([
      this.prisma.sale.findMany({ where: { branchId: { in: ids }, status: { not: 'VOID' }, createdAt: range }, include: { lines: true, payments: { select: { method: true } } } }),
      this.prisma.expense.findMany({ where: { branchId: { in: ids }, voided: false, date: range }, select: { category: true, amount: true, date: true } }),
      this.prisma.cashMovement.findMany({ where: { type: 'KELUAR', createdAt: range, shift: { branchId: { in: ids } } }, select: { amount: true, createdAt: true } }),
      this.prisma.urmEntry.aggregate({ where: { branchId: { in: ids }, createdAt: range }, _sum: { amount: true } }),
    ]);
    const pids = [...new Set(sales.flatMap((x) => x.lines.map((l) => l.productId)))];
    const [prods, users, custs] = await Promise.all([
      this.prisma.product.findMany({ where: { id: { in: pids } }, select: { id: true, name: true, subCategory: { select: { category: { select: { name: true } } } } } }),
      this.prisma.user.findMany({ where: { id: { in: [...new Set(sales.map((x) => x.cashierId))] } }, select: { id: true, name: true } }),
      this.prisma.customer.findMany({ where: { id: { in: [...new Set(sales.map((x) => x.customerId).filter(Boolean) as string[])] } }, select: { id: true, name: true } }),
    ]);
    const P = new Map(prods.map((p) => [p.id, p])), U = new Map(users.map((x) => [x.id, x.name])), C = new Map(custs.map((x) => [x.id, x.name]));
    const M: Record<string, string> = { TUNAI: 'Tunai', QRIS: 'QRIS', TRANSFER: 'Transfer', PIUTANG: 'Piutang' };
    const rows: { inv: string; at: Date; branchId: string; kasir: string; cust: string; seg: 'rekan' | 'konsumen'; ch: string; pid: string; prod: string; kat: string; m: string; jual: number; hpp: number; qty: number }[] = [];
    const adj: { inv: string; at: Date; seg: string; amount: number }[] = [];
    for (const x of sales) {
      const seg = x.tier === 'REKAN' ? 'rekan' : 'konsumen';
      const ms = [...new Set(x.payments.map((p) => p.method))];
      const m = ms.length > 1 ? 'Campuran' : M[ms[0] ?? ''] ?? ms[0] ?? '-';
      for (const l of x.lines) {
        const q = l.qty - l.returnedQty; if (q <= 0) continue;
        const p = P.get(l.productId);
        rows.push({ inv: x.invoiceNo, at: x.createdAt, branchId: x.branchId, kasir: U.get(x.cashierId) ?? '-', cust: x.customerId ? C.get(x.customerId) ?? '-' : 'Umum', seg, ch: x.channel, pid: l.productId, prod: p?.name ?? l.productId, kat: p?.subCategory?.category?.name ?? 'Tanpa kategori', m, jual: q * l.unitPrice, hpp: q * l.unitCost, qty: q * l.conversion });
      }
      // pembulatan & diskon nota (total − subtotal) ikut ke penjualan seperti preview
      if (x.total - x.subtotal) adj.push({ inv: x.invoiceNo, at: x.createdAt, seg, amount: x.total - x.subtotal });
    }
    const ex: Record<string, number> = {};
    for (const e of exp) ex[e.category] = (ex[e.category] ?? 0) + e.amount;
    const kas = cash.reduce((a, c) => a + c.amount, 0); if (kas) ex['Kas keluar kasir'] = kas;
    return { rows, adj, expenses: ex, urm: urm._sum.amount ?? 0 };
  }

  /** Laporan Poin: poin dari belanja lunas (tanpa ongkir), per konsumen. Estimasi bila program nonaktif. */
  @Get('points')
  async points(@CurrentUser() u: SessionUser, @Query('from') from: string, @Query('to') to: string, @Query('branchId') branchId?: string) {
    const ids = await this.branches(u, branchId);
    const cfg = (await this.prisma.setting.findUnique({ where: { key: 'loyalty' } }))?.value as { enabled?: boolean; appliesTo?: string[]; spendPerPoint?: number; pointValue?: number } | undefined;
    const spend = Math.max(1, cfg?.spendPerPoint ?? 10000), value = cfg?.pointValue ?? 100, applies = cfg?.appliesTo ?? [];
    const sales = await this.prisma.sale.findMany({ where: { branchId: { in: ids }, status: 'SELESAI', customerId: { not: null }, createdAt: { gte: new Date(from), lte: new Date(to) } }, select: { customerId: true, total: true, paid: true } });
    const by = new Map<string, number>();
    for (const x of sales) if (x.paid >= x.total) by.set(x.customerId!, (by.get(x.customerId!) ?? 0) + x.total);
    const custs = await this.prisma.customer.findMany({ where: { id: { in: [...by.keys()] } }, select: { id: true, name: true, category: true } });
    const tag: Record<string, string> = { KONSUMEN: 'RETAIL', WARUNG: 'WARUNG_AGEN' };
    const rows = custs.map((c) => { const v = by.get(c.id) ?? 0, ok = !!tag[c.category] && (applies.length === 0 || applies.includes(tag[c.category]!)); return { name: c.name, category: c.category, spend: v, ok, points: ok ? Math.floor(v / spend) : 0 }; }).sort((a, b) => b.points - a.points);
    return { enabled: !!cfg?.enabled, spendPerPoint: spend, pointValue: value, rows };
  }

  /** Dashboard: periode ini vs periode sebelumnya yang sama panjang. */
  @Get('dashboard')
  async dashboard(@CurrentUser() u: SessionUser, @Query('from') from: string, @Query('to') to: string, @Query('branchId') branchId?: string) {
    const ids = await this.branches(u, branchId);
    const f = new Date(from), t = new Date(to), span = t.getTime() - f.getTime();
    const [cur, prev] = await Promise.all([this.period(ids, f, t), this.period(ids, new Date(f.getTime() - span - 1), new Date(f.getTime() - 1))]);
    const [lowStock, poWaiting] = await Promise.all([
      this.prisma.stockBalance.count({ where: { branchId: { in: ids }, onHand: { lte: 10 } } }),
      this.prisma.purchaseOrder.count({ where: { branchId: { in: ids }, status: 'DIAJUKAN' } }),
    ]);
    const methods = await this.prisma.salePayment.groupBy({ by: ['method'], where: { sale: { branchId: { in: ids }, status: 'SELESAI', createdAt: { gte: f, lte: t } } }, _sum: { amount: true } });
    const s = cur.summary, p = prev.summary;
    // Produk terlaris (omzet bersih setelah retur) dan stok paling menipis, untuk panel Dashboard.
    const top = new Map<string, { omzet: number; qty: number }>();
    for (const sale of cur.sales) {
      if (sale.status === 'VOID') continue;
      for (const l of sale.lines) {
        const net = l.qty - l.returnedQty;
        const e = top.get(l.productId) ?? { omzet: 0, qty: 0 };
        e.omzet += net * l.unitPrice; e.qty += net * l.conversion;
        top.set(l.productId, e);
      }
    }
    const lowRows = await this.prisma.stockBalance.findMany({ where: { branchId: { in: ids }, onHand: { lte: 10 } }, orderBy: { onHand: 'asc' }, take: 8 });
    const nameMap = new Map((await this.prisma.product.findMany({ where: { id: { in: [...top.keys(), ...lowRows.map((r) => r.productId)] } }, select: { id: true, name: true, baseUnit: true } })).map((x) => [x.id, x]));
    const topProducts = [...top.entries()].sort((a, b) => b[1].omzet - a[1].omzet).slice(0, 5).map(([id, v]) => ({ name: nameMap.get(id)?.name ?? id, ...v }));
    const lowItems = lowRows.map((r) => ({ name: nameMap.get(r.productId)?.name ?? r.productId, unit: nameMap.get(r.productId)?.baseUnit ?? '', onHand: r.onHand, reserved: r.reserved }));
    // Laba bersih per hari = laba kotor − pengeluaran hari itu + URM hari itu; piutang belum lunas.
    const wib = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
    const [exps, urms, recv] = await Promise.all([
      this.prisma.expense.findMany({ where: { branchId: { in: ids }, voided: false, date: { gte: f, lte: t } }, select: { date: true, amount: true } }),
      this.prisma.urmEntry.findMany({ where: { branchId: { in: ids }, createdAt: { gte: f, lte: t } }, select: { createdAt: true, amount: true } }),
      this.prisma.sale.findMany({ where: { branchId: { in: ids }, status: 'SELESAI' }, select: { total: true, paid: true } }),
    ]);
    const adj = new Map<string, number>();
    for (const e of exps) adj.set(wib(e.date), (adj.get(wib(e.date)) ?? 0) - e.amount);
    for (const r of urms) adj.set(wib(r.createdAt), (adj.get(wib(r.createdAt)) ?? 0) + r.amount);
    const perDay = byDay(cur.sales.map(toLite)).map((d) => ({ ...d, bersih: d.kotor + (adj.get(d.date) ?? 0) }));
    const open = recv.filter((r) => r.paid < r.total);
    const piutang = { amount: open.reduce((a, r) => a + r.total - r.paid, 0), count: open.length };
    return {
      topProducts, lowItems, piutang,
      omzet: s.total.omzet, omzetChange: changePct(s.total.omzet, p.total.omzet),
      trx: s.total.trx, trxChange: changePct(s.total.trx, p.total.trx),
      labaKotor: s.total.labaKotor, labaKotorChange: changePct(s.total.labaKotor, p.total.labaKotor),
      labaBersih: s.labaBersih, labaBersihChange: changePct(s.labaBersih, p.labaBersih),
      konsumen: s.konsumen, rekan: s.rekan, perDay,
      lowStock, poWaiting, methods: methods.map((m) => ({ method: m.method, amount: m._sum.amount ?? 0 })),
    };
  }

  /** Matriks pengeluaran: kategori x cabang. */
  @Get('expenses')
  async expenses(@CurrentUser() u: SessionUser, @Query('from') from: string, @Query('to') to: string, @Query('branchId') branchId?: string) {
    const ids = await this.branches(u, branchId);
    const rows = await this.prisma.expense.groupBy({ by: ['category', 'branchId'], where: { branchId: { in: ids }, voided: false, date: { gte: new Date(from), lte: new Date(to) } }, _sum: { amount: true } });
    const branches = await this.prisma.branch.findMany({ where: { id: { in: ids } }, select: { id: true, name: true }, orderBy: { code: 'asc' } });
    const cats = [...new Set(rows.map((r) => r.category))].sort();
    return { branches, rows: cats.map((c) => ({ category: c, per: Object.fromEntries(branches.map((b) => [b.id, rows.find((r) => r.category === c && r.branchId === b.id)?._sum.amount ?? 0])) })) };
  }

  /** Riwayat penyesuaian stok (Superadmin). */
  @Roles('SUPERADMIN')
  @Get('adjustments')
  async adjustments(@Query('from') from: string, @Query('to') to: string, @Query('branchId') branchId?: string) {
    const rows = await this.prisma.stockMovement.findMany({ where: { type: { in: ['PENYESUAIAN', 'OPNAME', 'STOK_TIDAK_LAYAK'] }, ...(branchId ? { branchId } : {}), createdAt: { gte: new Date(from), lte: new Date(to) } }, orderBy: { createdAt: 'desc' }, take: 500 });
    const names = new Map((await this.prisma.product.findMany({ where: { id: { in: rows.map((r) => r.productId) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
    const br = new Map((await this.prisma.branch.findMany({ select: { id: true, name: true } })).map((b) => [b.id, b.name]));
    const cost = new Map((await this.prisma.productUnit.findMany({ where: { productId: { in: rows.map((r) => r.productId) }, conversion: 1 }, select: { productId: true, costPrice: true } })).map((x) => [x.productId, x.costPrice]));
    return rows.map((r) => ({ ...r, name: names.get(r.productId) ?? r.productId, branch: br.get(r.branchId) ?? r.branchId, value: Math.abs(r.qty) * (cost.get(r.productId) ?? 0), reason: (r.note ?? '-').split(' · ')[0] }));
  }

  @Get('urm')
  async urm(@CurrentUser() u: SessionUser, @Query('from') from: string, @Query('to') to: string, @Query('branchId') branchId?: string) {
    const ids = await this.branches(u, branchId);
    const rows = await this.prisma.urmEntry.findMany({ where: { branchId: { in: ids }, createdAt: { gte: new Date(from), lte: new Date(to) } }, orderBy: { createdAt: 'desc' }, take: 500 });
    const names = new Map((await this.prisma.product.findMany({ where: { id: { in: rows.map((r) => r.productId) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
    const pos = new Map((await this.prisma.purchaseOrder.findMany({ where: { id: { in: rows.map((r) => r.poId).filter(Boolean) as string[] } }, select: { id: true, number: true } })).map((p) => [p.id, p.number]));
    return { total: rows.reduce((s, r) => s + r.amount, 0), rows: rows.map((r) => ({ ...r, name: names.get(r.productId) ?? r.productId, poNumber: r.poId ? pos.get(r.poId) ?? '-' : '-' })) };
  }
}

@Module({ controllers: [ReportsController] })
export class ReportsModule {}
