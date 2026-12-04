import { verify } from '@node-rs/argon2';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StockService } from '../stock/stock.service';
import { canAccessBranch, type AccessUser } from '../common/access';
import { productImages } from '../master/product-images';
import { roundUp100, unitPriceFor, withBranchPrice, type Tier } from '../master/pricing';
import { canRefund, closeDiff, creditAllowed, expectedCash, invoiceNo, settle, subtotalOf, totalWithRounding, type Pay, type PayMethod, CASH_TOLERANCE } from './sales-rules';

export interface SaleInput {
  clientUuid: string;
  branchId: string;
  customerId?: string;
  discount?: number;
  lines: { productId: string; unitName: string; qty: number; overridePrice?: number }[];
  qrisRef?: string;
  payments: Pay[];
}

/** Data tambahan untuk transaksi yang dibuat saat kasir offline. */
export interface OfflineMeta { offlineNo: string; at: Date }

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService, private readonly stock: StockService) {}

  /** Baca beberapa Global Settings sekaligus (nilai bawaan bila belum ada). */
  private async cfg<T extends Record<string, unknown>>(defaults: T): Promise<T> {
    const rows = await this.prisma.setting.findMany({ where: { key: { in: Object.keys(defaults) } } });
    const out: Record<string, unknown> = { ...defaults };
    for (const r of rows) out[r.key] = r.value;
    return out as T;
  }

  private guard(user: AccessUser, branchId: string) {
    if (!canAccessBranch(user, branchId)) throw new ForbiddenException('Tidak punya akses ke cabang ini');
  }

  /** Katalog kasir: barang aktif + semua satuan/harga + stok tersedia di cabang. */
  async catalog(user: AccessUser, branchId: string, q?: string) {
    this.guard(user, branchId);
    const products = await this.prisma.product.findMany({
      where: { isActive: true, ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { code: { contains: q } }, { barcode: q }] } : {}) },
      include: { units: true, subCategory: { select: { name: true, categoryId: true } } },
      omit: { imageUrl: true },
      orderBy: { name: 'asc' },
      take: 120,
    });
    const [bals, ovs, br] = await Promise.all([
      this.prisma.stockBalance.findMany({ where: { branchId, productId: { in: products.map((p) => p.id) } } }),
      this.prisma.productBranchPrice.findMany({ where: { branchId, productId: { in: products.map((p) => p.id) } } }),
      this.prisma.branch.findUnique({ where: { id: branchId }, select: { type: true } }),
    ]);
    const m = new Map(bals.map((b) => [b.productId, b.onHand - b.reserved]));
    // Cabang retail tidak menampilkan produk bertipe Grosir. Harga khusus cabang menimpa harga pusat.
    const imgs = await productImages(this.prisma, products.map((p) => p.id));
    return products.filter((p) => br?.type !== 'RETAIL' || p.productType !== 'GROSIR').map((p) => ({
      ...p, hasImage: imgs.has(p.id), img: imgs.get(p.id) ?? null, available: m.get(p.id) ?? 0,
      units: withBranchPrice(p.units, ovs.filter((o) => o.productId === p.id)).map((u) => (p.allowWarung ? u : { ...u, priceWarung: 0 })),
    }));
  }

  currentShift(user: AccessUser, branchId: string) {
    this.guard(user, branchId);
    return this.prisma.shift.findFirst({ where: { cashierId: user.id, branchId, status: 'OPEN' } });
  }

  // ---- Pelanggan ----
  /** Cari pelanggan lewat nomor HP (min 4 digit). Cabang rekan disembunyikan. */
  searchCustomers(q: string) {
    if (q.replace(/\D/g, '').length < 4) throw new BadRequestException('Ketik minimal 4 digit nomor HP');
    return this.prisma.customer.findMany({ where: { isActive: true, cabRefId: null, phone: { contains: q.replace(/\D/g, '') } }, take: 20 });
  }
  /** Semua cabang aktif (untuk memilih cabang rekan di kasir). */
  partnerBranches() {
    return this.prisma.branch.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true }, orderBy: { code: 'asc' } });
  }

  /** Pelanggan "cabang rekan": dibuat sekali per cabang, kategori Rekan, tidak tampil di Data Konsumen. */
  async branchCustomer(user: AccessUser, branchId: string) {
    const br = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!br) throw new NotFoundException('Cabang tidak ditemukan');
    return this.prisma.customer.upsert({
      where: { cabRefId: branchId },
      create: { name: br.name, category: 'REKAN', cabRefId: branchId, creditLimit: 20_000_000, dueDays: 14 },
      update: {},
    });
  }

  createCustomer(b: { name: string; phone?: string; address?: string; note?: string; category: 'KONSUMEN' | 'WARUNG' | 'REKAN'; creditLimit?: number; dueDays?: number }) {
    return this.prisma.customer.create({ data: b }).catch((e: { code?: string }) => {
      if (e.code === 'P2002') throw new BadRequestException('Nomor HP sudah terdaftar');
      throw e;
    });
  }

  // ---- Shift ----
  async openShift(user: AccessUser, b: { branchId: string; terminal: string; openingCash: number }) {
    this.guard(user, b.branchId);
    const open = await this.prisma.shift.findFirst({ where: { cashierId: user.id, status: 'OPEN' } });
    if (open) {
      const br = await this.prisma.branch.findUnique({ where: { id: open.branchId }, select: { name: true } });
      throw new BadRequestException(`Kamu masih punya shift terbuka di ${br?.name.replace('2M Sembako - ', '') ?? 'cabang lain'} (terminal ${open.terminal}). Pilih cabang itu lalu tutup shift-nya dulu.`);
    }
    const clash = await this.prisma.shift.findFirst({ where: { branchId: b.branchId, terminal: b.terminal, status: 'OPEN' } });
    if (clash) throw new BadRequestException('Terminal ini masih dipakai shift lain');
    return this.prisma.shift.create({ data: { branchId: b.branchId, terminal: b.terminal, cashierId: user.id, openingCash: b.openingCash } });
  }

  private async flow(shiftId: string) {
    const shift = await this.prisma.shift.findUniqueOrThrow({ where: { id: shiftId } });
    const sales = await this.prisma.salePayment.findMany({ where: { sale: { shiftId, status: 'SELESAI' }, method: 'TUNAI' } });
    const sales2 = await this.prisma.sale.findMany({ where: { shiftId, status: 'SELESAI' }, select: { change: true } });
    const moves = await this.prisma.cashMovement.findMany({ where: { shiftId } });
    const refunds = await this.prisma.saleReturn.findMany({ where: { shiftId, refundMethod: 'TUNAI' } });
    const receipts = await this.prisma.receivablePayment.findMany({ where: { shiftId, method: 'TUNAI', voided: false } });
    const sum = (t: string) => moves.filter((m) => m.type === t).reduce((s, m) => s + m.amount, 0);
    return {
      shift,
      flow: {
        openingCash: shift.openingCash,
        cashSales: sales.reduce((s, p) => s + p.amount, 0) - sales2.reduce((s, x) => s + x.change, 0),
        cashIn: sum('MASUK') + receipts.reduce((t, r) => t + r.amount, 0), cashOut: sum('KELUAR'), deposit: sum('SETOR'),
        cashRefunds: refunds.reduce((s, r) => s + r.amount, 0),
      },
    };
  }

  /** Laporan X (boleh dilihat saat shift jalan). */
  async reportX(user: AccessUser, shiftId: string) {
    const { shift, flow } = await this.flow(shiftId);
    this.guard(user, shift.branchId);
    return { shift, flow, expectedCash: expectedCash(flow) };
  }

  async cashMove(user: AccessUser, shiftId: string, type: 'MASUK' | 'KELUAR' | 'SETOR', amount: number, note?: string) {
    const shift = await this.prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift || shift.status !== 'OPEN') throw new BadRequestException('Shift tidak terbuka');
    this.guard(user, shift.branchId);
    return this.prisma.cashMovement.create({ data: { shiftId, type, amount, note } });
  }

  /** Laporan Shift: semua shift cabang yang boleh diakses. Selisih di atas toleransi perlu verifikasi. */
  async listShifts(user: AccessUser, branchId?: string) {
    if (branchId) this.guard(user, branchId);
    const ids = branchId ? [branchId] : user.allBranches ? undefined : user.branchIds;
    const shifts = await this.prisma.shift.findMany({ where: ids ? { branchId: { in: ids } } : {}, orderBy: { openedAt: 'desc' }, take: 150 });
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: [...new Set(shifts.flatMap((x) => [x.cashierId, x.approvedById].filter(Boolean) as string[]))] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    const sales = await this.prisma.sale.groupBy({ by: ['shiftId'], where: { shiftId: { in: shifts.map((x) => x.id) }, status: 'SELESAI' }, _sum: { total: true }, _count: true });
    const sm = new Map(sales.map((x) => [x.shiftId, x]));
    const out = [];
    const tol = Number((await this.cfg({ cash_tolerance: CASH_TOLERANCE as unknown })).cash_tolerance) || CASH_TOLERANCE;
    for (const sh of shifts) {
      const { flow } = await this.flow(sh.id);
      const big = sh.status === 'CLOSED' && Math.abs(sh.diff ?? 0) > tol;
      const verified = !!sh.verifiedAt || !!sh.approvedById || !big;
      out.push({
        id: sh.id, branchId: sh.branchId, terminal: sh.terminal, cashier: users.get(sh.cashierId) ?? '-', status: sh.status, openedAt: sh.openedAt, closedAt: sh.closedAt,
        openingCash: sh.openingCash, omzet: sm.get(sh.id)?._sum.total ?? 0, trx: sm.get(sh.id)?._count ?? 0, cashSales: flow.cashSales,
        expectedCash: sh.expectedCash, countedCash: sh.countedCash, diff: sh.diff, reason: sh.diffReason, big, verified,
        verifiedBy: sh.verifiedBy ?? (sh.approvedById ? `${users.get(sh.approvedById) ?? ''} (PIN)` : null), verifyNote: sh.verifyNote,
        leftInDrawer: sh.leftInDrawer, deposited: sh.deposited,
      });
    }
    return { tolerance: tol, rows: out };
  }

  async shiftDetail(user: AccessUser, id: string) {
    const r = await this.reportX(user, id);
    const moves = await this.prisma.cashMovement.findMany({ where: { shiftId: id }, orderBy: { createdAt: 'asc' } });
    const pays = await this.prisma.salePayment.groupBy({ by: ['method'], where: { sale: { shiftId: id, status: 'SELESAI' } }, _sum: { amount: true } });
    return { ...r, moves, perMethod: pays.map((p) => ({ method: p.method, amount: p._sum.amount ?? 0 })) };
  }

  async verifyShift(user: AccessUser & { name?: string }, id: string, note?: string) {
    const sh = await this.prisma.shift.findUnique({ where: { id } });
    if (!sh) throw new NotFoundException('Shift tidak ditemukan');
    this.guard(user, sh.branchId);
    if (sh.status !== 'CLOSED') throw new BadRequestException('Shift masih berjalan');
    return this.prisma.shift.update({ where: { id }, data: { verifiedBy: user.name ?? user.id, verifiedAt: new Date(), verifyNote: note } });
  }

  /** Sisa laci shift terakhir di terminal ini (usulan kas awal). */
  async lastLeft(user: AccessUser, branchId: string, terminal: string) {
    this.guard(user, branchId);
    const last = await this.prisma.shift.findFirst({ where: { branchId, terminal, status: 'CLOSED' }, orderBy: { closedAt: 'desc' } });
    return { leftInDrawer: last?.leftInDrawer ?? null };
  }

  /** Tutup shift (Laporan Z). Selisih besar wajib beralasan; bila PIN override di-set, wajib PIN Kepala Cabang. */
  async closeShift(user: AccessUser, shiftId: string, countedCash: number, reason?: string, leftInDrawer?: number, pin?: string) {
    const { shift, flow } = await this.flow(shiftId);
    this.guard(user, shift.branchId);
    if (shift.status !== 'OPEN') throw new BadRequestException('Shift sudah ditutup');
    const exp = expectedCash(flow);
    const tol = Number((await this.cfg({ cash_tolerance: CASH_TOLERANCE as unknown })).cash_tolerance) || CASH_TOLERANCE;
    const { diff, needsReason } = closeDiff(exp, countedCash, tol);
    if (needsReason && !reason?.trim()) throw new BadRequestException('Selisih kas melebihi toleransi, alasan wajib diisi');
    let approvedById: string | null = null;
    if (needsReason) {
      const cfg = await this.prisma.setting.findUnique({ where: { key: 'shift_require_kacab_pin' } });
      if (cfg?.value !== false) approvedById = await this.checkKacabPin(shift.id, shift.branchId, pin);
    }
    const left = Math.min(leftInDrawer ?? countedCash, countedCash);
    return this.prisma.shift.update({ where: { id: shiftId }, data: { status: 'CLOSED', closedAt: new Date(), expectedCash: exp, countedCash, diff, diffReason: reason, leftInDrawer: left, deposited: countedCash - left, approvedById } });
  }

  /** PIN pribadi Kepala Cabang cabang itu (atau Superadmin). 5 kali salah per shift = terkunci 5 menit. */
  private pinFails = new Map<string, { n: number; until: number }>();
  private async checkKacabPin(shiftId: string, branchId: string, pin?: string): Promise<string> {
    const f = this.pinFails.get(shiftId);
    if (f && f.until > Date.now()) throw new BadRequestException('Terlalu banyak PIN salah. Coba lagi 5 menit lagi.');
    if (!pin || !/^\d{4,8}$/.test(pin)) throw new BadRequestException('Selisih besar: minta Kepala Cabang memasukkan PIN-nya');
    const approvers = await this.prisma.user.findMany({
      where: { isActive: true, pinHash: { not: null }, OR: [{ role: 'SUPERADMIN' }, { role: 'KEPALA_CABANG', OR: [{ allBranches: true }, { branches: { some: { branchId } } }] }] },
      select: { id: true, pinHash: true },
    });
    if (approvers.length === 0) throw new BadRequestException('Belum ada Kepala Cabang cabang ini yang membuat PIN. Buat di menu PIN Saya.');
    for (const a of approvers) if (a.pinHash && (await verify(a.pinHash, pin))) { this.pinFails.delete(shiftId); return a.id; }
    const n = (f?.n ?? 0) + 1;
    this.pinFails.set(shiftId, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
    throw new BadRequestException(n >= 5 ? 'PIN salah 5 kali. Terkunci 5 menit.' : 'PIN Kepala Cabang salah');
  }

  // ---- Draft Invoice (transaksi ditahan, stok dikunci) ----
  async holdSale(user: AccessUser & { name?: string }, b: { branchId: string; terminal: string; customer?: unknown; cart: unknown; total: number; lines: { productId: string; qty: number }[] }) {
    this.guard(user, b.branchId);
    const c = await this.cfg({ ttl_kasir: 30 as unknown });
    const ttl = Math.max(1, Number(c.ttl_kasir) || 30);
    const n = await this.prisma.heldSale.count({ where: { branchId: b.branchId } });
    const number = `DRF-${Date.now().toString(36).toUpperCase()}-${n + 1}`;
    const keys: string[] = [];
    try {
      for (const [i, l] of b.lines.entries()) {
        const key = `held:${number}:${i}`;
        await this.stock.reserve({ key, branchId: b.branchId, productId: l.productId, qty: l.qty, channel: 'KASIR', ttlMin: ttl });
        keys.push(key);
      }
    } catch (e) { for (const k of keys) await this.stock.release(k).catch(() => undefined); throw e; }
    return this.prisma.heldSale.create({ data: { number, branchId: b.branchId, terminal: b.terminal, cashierId: user.id, cashierName: user.name ?? '', customer: (b.customer ?? undefined) as never, cart: b.cart as never, total: b.total, reservationKeys: keys, expiresAt: new Date(Date.now() + ttl * 60_000) } });
  }

  async listHeld(user: AccessUser, branchId?: string) {
    const ids = branchId ? [branchId] : (user.allBranches ? undefined : user.branchIds);
    if (branchId) this.guard(user, branchId);
    return this.prisma.heldSale.findMany({ where: ids ? { branchId: { in: ids } } : {}, orderBy: { createdAt: 'desc' } });
  }

  /** Lepas kunci stok dan hapus draft. resume=true mengembalikan isi keranjang ke kasir. */
  async dropHeld(user: AccessUser, id: string) {
    const h = await this.prisma.heldSale.findUnique({ where: { id } });
    if (!h) throw new BadRequestException('Draft tidak ditemukan');
    this.guard(user, h.branchId);
    for (const k of (h.reservationKeys as string[]) ?? []) await this.stock.release(k).catch(() => undefined);
    await this.prisma.heldSale.delete({ where: { id } });
    return h;
  }

  // ---- Penjualan ----
  async sell(user: AccessUser, input: SaleInput, offline?: OfflineMeta) {
    this.guard(user, input.branchId);
    const dup = await this.prisma.sale.findUnique({ where: { clientUuid: input.clientUuid }, include: { lines: true, payments: true } });
    if (dup) return dup; // idempoten

    const branch = await this.prisma.branch.findUniqueOrThrow({ where: { id: input.branchId } });
    const customer = input.customerId ? await this.prisma.customer.findUnique({ where: { id: input.customerId } }) : null;
    if (input.customerId && !customer) throw new BadRequestException('Pelanggan tidak ditemukan');
    const tier: Tier = customer?.category === 'REKAN' ? 'REKAN' : customer?.category === 'WARUNG' ? 'WARUNG' : 'RETAIL';
    const set = await this.cfg({ price_input_disabled: false as unknown, discount_controls_mode: 'force_disabled' as unknown, allow_negative_stock: false as unknown, additional_branch_price: 0 as unknown });
    const fixedPrice = set.price_input_disabled === true;
    const addBranch = customer?.cabRefId ? Math.max(0, Number(set.additional_branch_price) || 0) : 0;
    // Penjualan offline disinkron apa adanya (harga & diskon sudah terjadi di toko).
    if (!offline) {
      if (fixedPrice && input.lines.some((l) => l.overridePrice !== undefined)) throw new BadRequestException('Harga baku aktif: harga tidak bisa diubah manual di kasir');
      const d = input.discount ?? 0, mode = String(set.discount_controls_mode);
      if (d > 0 && mode === 'force_disabled') throw new BadRequestException('Diskon dimatikan di Global Settings');
      if (d > 0 && mode === 'conditionally_disabled' && !['SUPERADMIN', 'KEPALA_CABANG'].includes(user.role)) throw new BadRequestException('Diskon hanya boleh diberikan Kepala Cabang atau Superadmin');
    }

    const pids = input.lines.map((l) => l.productId);
    const [rawUnits, ovs, prods] = await Promise.all([
      this.prisma.productUnit.findMany({ where: { productId: { in: pids } } }),
      this.prisma.productBranchPrice.findMany({ where: { branchId: input.branchId, productId: { in: pids } } }),
      this.prisma.product.findMany({ where: { id: { in: pids } }, select: { id: true, allowWarung: true } }),
    ]);
    const noWarung = new Set(prods.filter((p) => !p.allowWarung).map((p) => p.id));
    const units = pids.flatMap((pid) => withBranchPrice(rawUnits.filter((u) => u.productId === pid), ovs.filter((o) => o.productId === pid)).map((u) => (noWarung.has(pid) ? { ...u, priceWarung: 0 } : u)));
    const lines = input.lines.map((l) => {
      const u = units.find((x) => x.productId === l.productId && x.unitName.toLowerCase() === l.unitName.toLowerCase());
      if (!u) throw new BadRequestException(`Satuan ${l.unitName} tidak ada`);
      try {
        let unitPrice: number;
        if (l.overridePrice !== undefined && (!fixedPrice || offline)) {
          unitPrice = l.overridePrice;
        } else if (addBranch > 0 && tier === 'REKAN') unitPrice = u.costPrice + addBranch * u.conversion; // jual ke cabang lain: modal + biaya tambahan per unit dasar
        else unitPrice = unitPriceFor({ unit: u, tier, qty: l.qty });
        return { productId: l.productId, unitName: u.unitName, conversion: u.conversion, qty: l.qty, unitPrice, unitCost: u.costPrice };
      } catch (e) { throw new BadRequestException((e as Error).message); }
    });

    const subtotal = subtotalOf(lines);
    if ((input.discount ?? 0) > subtotal) throw new BadRequestException('Diskon melebihi subtotal');
    let tot: { total: number; rounding: number };
    let st: ReturnType<typeof settle>;
    try {
      tot = totalWithRounding(subtotal, input.discount ?? 0);
      st = settle(tot.total, input.payments, !!customer);
    } catch (e) { throw new BadRequestException((e as Error).message); }

    // QRIS dinamis (payment gateway): pastikan benar-benar lunas & nominalnya cocok.
    if (input.qrisRef) {
      const pay = await this.prisma.payment.findUnique({ where: { orderRef: input.qrisRef } });
      const qAmt = input.payments.filter((p) => p.method === 'QRIS').reduce((a, p) => a + p.amount, 0);
      if (!pay || pay.status !== 'PAID') throw new BadRequestException('Pembayaran QRIS belum lunas');
      if (pay.amount !== qAmt) throw new BadRequestException('Nominal QRIS tidak sama dengan yang dibayar');
      if (await this.prisma.sale.findFirst({ where: { qrisRef: input.qrisRef }, select: { id: true } })) throw new BadRequestException('QRIS ini sudah dipakai transaksi lain');
    }
    if (offline && input.payments.some((p) => p.method !== 'TUNAI')) throw new BadRequestException('Transaksi offline hanya boleh Tunai');
    const shift = await this.prisma.shift.findFirst({ where: { cashierId: user.id, branchId: input.branchId, status: 'OPEN' } });
    // Offline: shift mungkin sudah ditutup saat sinkron; transaksi tetap diterima (barang sudah keluar) dan ditandai.
    if (!offline && input.payments.some((p) => p.method === 'TUNAI') && !shift) throw new BadRequestException('Buka shift dulu untuk transaksi tunai');

    if (st.piutang > 0 && customer) {
      const debts = await this.prisma.sale.findMany({ where: { customerId: customer.id, status: 'SELESAI' }, include: { payments: true } });
      const outstanding = debts.reduce((s, x) => s + x.payments.filter((p) => p.method === 'PIUTANG').reduce((a, p) => a + p.amount, 0), 0);
      const chk = creditAllowed({ limit: customer.creditLimit, outstanding, hasOverdue: false }, st.piutang);
      if (!chk.ok) throw new BadRequestException(`Piutang ditolak: ${chk.reason}`);
    }

    return this.prisma.$transaction(async (tx) => {
      const day = offline?.at ?? new Date();
      const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
      const seq = (await tx.sale.count({ where: { branchId: input.branchId, createdAt: { gte: start, lt: new Date(start.getTime() + 86_400_000) } } })) + 1;
      const sale = await tx.sale.create({
        data: {
          invoiceNo: invoiceNo(branch.code, day, seq), clientUuid: input.clientUuid, branchId: input.branchId, shiftId: shift?.id, cashierId: user.id,
          customerId: customer?.id, tier: customer?.category ?? 'KONSUMEN', subtotal, discount: input.discount ?? 0, rounding: tot.rounding, total: tot.total,
          paid: input.payments.reduce((s, p) => s + p.amount, 0), change: st.change,
          ...(offline ? { createdAt: day, isOffline: true, offlineNo: offline.offlineNo } : {}),
          ...(input.qrisRef ? { qrisRef: input.qrisRef } : {}),
          lines: { create: lines }, payments: { create: input.payments },
        },
        include: { lines: true, payments: true },
      });
      const negatives: string[] = [];
      for (const l of lines) {
        const bal = await this.stock.move(tx, { branchId: input.branchId, productId: l.productId, delta: -(l.qty * l.conversion), type: 'PENJUALAN', refType: 'sale', refId: sale.invoiceNo, userId: user.id, force: !!offline || set.allow_negative_stock === true });
        if (bal.onHand < 0) negatives.push(l.productId);
      }
      if (negatives.length > 0) {
        await tx.sale.update({ where: { id: sale.id }, data: { flagged: true, flagNote: `Stok minus ${offline ? 'setelah sinkron offline' : 'karena Izinkan stok minus aktif'} (${negatives.length} barang). Cek dan sesuaikan stok.` } });
        return { ...sale, flagged: true };
      }
      return sale;
    });
  }

  /** Sinkron antrean offline. Tiap transaksi diproses sendiri; hasil per transaksi dikembalikan. */
  async sync(user: AccessUser, items: (SaleInput & OfflineMeta)[]) {
    const out: { clientUuid: string; ok: boolean; invoiceNo?: string; flagged?: boolean; error?: string }[] = [];
    const now = Date.now();
    for (const it of items) {
      try {
        // Waktu kejadian dari perangkat dibatasi: tidak di masa depan, maksimal 7 hari ke belakang.
        const at = new Date(Math.min(now, Math.max(now - 7 * 86_400_000, it.at.getTime())));
        const sale = await this.sell(user, it, { offlineNo: it.offlineNo, at });
        out.push({ clientUuid: it.clientUuid, ok: true, invoiceNo: sale.invoiceNo, flagged: 'flagged' in sale ? !!sale.flagged : false });
      } catch (e) {
        out.push({ clientUuid: it.clientUuid, ok: false, error: (e as Error).message });
      }
    }
    return out;
  }

  /** Void: stok kembali, transaksi ditandai VOID (dokumen yang sudah berefek tidak dihapus). */
  async voidSale(user: AccessUser, id: string, reason: string) {
    const sale = await this.prisma.sale.findUnique({ where: { id }, include: { lines: true } });
    if (!sale) throw new NotFoundException('Transaksi tidak ditemukan');
    this.guard(user, sale.branchId);
    if (sale.status === 'VOID') throw new BadRequestException('Sudah di-void');
    return this.prisma.$transaction(async (tx) => {
      for (const l of sale.lines) {
        const back = (l.qty - l.returnedQty) * l.conversion;
        if (back > 0) await this.stock.move(tx, { branchId: sale.branchId, productId: l.productId, delta: back, type: 'RETUR_JUAL', refType: 'void', refId: sale.invoiceNo, userId: user.id });
      }
      return tx.sale.update({ where: { id }, data: { status: 'VOID', voidReason: reason } });
    });
  }

  /** Retur parsial. Tunai butuh shift buka; Transfer/QRIS tidak. */
  async returnItems(user: AccessUser, saleId: string, items: { lineId: string; qty: number; damaged?: boolean }[], refundMethod: PayMethod, reason: string) {
    const sale = await this.prisma.sale.findUnique({ where: { id: saleId }, include: { lines: true } });
    if (!sale || sale.status !== 'SELESAI') throw new NotFoundException('Transaksi tidak ditemukan atau sudah di-void');
    this.guard(user, sale.branchId);
    // Retur tunai diambil dari laci shift yang sedang buka di cabang itu (milik sendiri diutamakan).
    const shift = (await this.prisma.shift.findFirst({ where: { cashierId: user.id, branchId: sale.branchId, status: 'OPEN' } })) ?? (await this.prisma.shift.findFirst({ where: { branchId: sale.branchId, status: 'OPEN' }, orderBy: { openedAt: 'desc' } }));
    if (!canRefund(refundMethod, !!shift)) throw new BadRequestException(refundMethod === 'PIUTANG' ? 'Metode refund tidak valid' : 'Retur tunai butuh shift yang terbuka');
    return this.prisma.$transaction(async (tx) => {
      let amount = 0;
      for (const it of items) {
        const l = sale.lines.find((x) => x.id === it.lineId);
        if (!l || it.qty <= 0 || l.returnedQty + it.qty > l.qty) throw new BadRequestException('Jumlah retur tidak valid');
        amount += it.qty * l.unitPrice;
        await tx.saleLine.update({ where: { id: l.id }, data: { returnedQty: { increment: it.qty } } });
        if (it.damaged) {
          // Barang rusak tidak masuk stok: dicatat pengeluaran Stok Tidak Layak Jual senilai modal.
          const cost = it.qty * l.unitCost;
          if (cost > 0) await tx.expense.create({ data: { branchId: sale.branchId, category: 'Stok Tidak Layak Jual', amount: cost, date: new Date(), note: `Retur rusak ${sale.invoiceNo}`, source: 'STOK_TIDAK_LAYAK', refId: l.productId, userId: user.id } });
        } else await this.stock.move(tx, { branchId: sale.branchId, productId: l.productId, delta: it.qty * l.conversion, type: 'RETUR_JUAL', refType: 'retur', refId: sale.invoiceNo, userId: user.id });
      }
      return tx.saleReturn.create({ data: { saleId, shiftId: shift?.id, refundMethod, amount: roundUp100(amount), reason, userId: user.id } });
    });
  }

  /** Data lengkap untuk cetak invoice (nama barang, cabang, pelanggan, kasir). */
  async invoiceData(user: AccessUser, id: string) {
    const sale = await this.prisma.sale.findUnique({ where: { id }, include: { lines: true, payments: true } });
    if (!sale) throw new NotFoundException('Transaksi tidak ditemukan');
    this.guard(user, sale.branchId);
    const [branch, customer, cashier, prods] = await Promise.all([
      this.prisma.branch.findUnique({ where: { id: sale.branchId } }),
      sale.customerId ? this.prisma.customer.findUnique({ where: { id: sale.customerId } }) : null,
      this.prisma.user.findUnique({ where: { id: sale.cashierId }, select: { name: true } }),
      this.prisma.product.findMany({ where: { id: { in: sale.lines.map((l) => l.productId) } }, select: { id: true, name: true } }),
    ]);
    const names = new Map(prods.map((p) => [p.id, p.name]));
    const due = customer && customer.dueDays > 0 ? new Date(sale.createdAt.getTime() + customer.dueDays * 86_400_000) : null;
    return {
      invoiceNo: sale.invoiceNo, createdAt: sale.createdAt, status: sale.status,
      // Nama di struk: Nama aplikasi (Global Settings) + nama cabang.
      branch: branch && { name: `${String((await this.cfg({ app_name: '2M Sembako' as unknown })).app_name || '2M Sembako')} - ${branch.name.replace(/^2M Sembako\s*-\s*/i, '')}`, address: branch.address, phone: branch.phone },
      customer: customer && { name: customer.name, phone: customer.phone },
      cashier: cashier?.name ?? '-', dueDate: due,
      lines: sale.lines.map((l) => ({ name: names.get(l.productId) ?? l.productId, unitName: l.unitName, qty: l.qty, unitPrice: l.unitPrice })),
      subtotal: sale.subtotal, discount: sale.discount, rounding: sale.rounding, total: sale.total, paid: sale.paid, change: sale.change,
      payments: sale.payments.map((p) => ({ method: p.method, amount: p.amount })),
      hasPiutang: sale.payments.some((p) => p.method === 'PIUTANG'),
    };
  }

  /** Riwayat Transaksi (back office): lintas cabang yang boleh diakses, per periode. */
  async listSales(user: AccessUser, q: { branchId?: string; from: Date; to: Date }) {
    if (q.branchId) this.guard(user, q.branchId);
    const ids = q.branchId ? [q.branchId] : user.allBranches ? undefined : user.branchIds;
    const sales = await this.prisma.sale.findMany({ where: { ...(ids ? { branchId: { in: ids } } : {}), createdAt: { gte: q.from, lte: q.to } }, include: { lines: true, payments: true, returns: true }, orderBy: { createdAt: 'desc' }, take: 1000 });
    const [custs, users, prods] = await Promise.all([
      this.prisma.customer.findMany({ where: { id: { in: sales.map((x) => x.customerId).filter(Boolean) as string[] } }, select: { id: true, name: true, cabRefId: true } }),
      this.prisma.user.findMany({ where: { id: { in: [...new Set(sales.map((x) => x.cashierId))] } }, select: { id: true, name: true } }),
      this.prisma.product.findMany({ where: { id: { in: [...new Set(sales.flatMap((x) => x.lines.map((l) => l.productId)))] } }, select: { id: true, name: true } }),
    ]);
    const cm = new Map(custs.map((c) => [c.id, c])), um = new Map(users.map((x) => [x.id, x.name])), pm = new Map(prods.map((x) => [x.id, x.name]));
    return sales.map((x) => {
      const c = x.customerId ? cm.get(x.customerId) : undefined;
      const status = x.status === 'VOID' ? 'Void' : x.returns.length ? 'Retur sebagian' : x.paid < x.total ? 'Piutang' : 'Lunas';
      return { id: x.id, invoiceNo: x.invoiceNo, createdAt: x.createdAt, branchId: x.branchId, customer: c?.name ?? 'Pelanggan Umum', toBranch: !!c?.cabRefId, cashier: um.get(x.cashierId) ?? '-', subtotal: x.subtotal, rounding: x.rounding, total: x.total, paid: x.paid, change: x.change, status, voidReason: x.voidReason ?? null,
        payments: x.payments.map((p) => ({ method: p.method, amount: p.amount })), lines: x.lines.map((l) => ({ id: l.id, name: pm.get(l.productId) ?? l.productId, unitName: l.unitName, qty: l.qty, returnedQty: l.returnedQty, unitPrice: l.unitPrice })) };
    });
  }

  history(user: AccessUser, branchId: string, take = 100) {
    this.guard(user, branchId);
    return this.prisma.sale.findMany({ where: { branchId }, include: { lines: true, payments: true }, orderBy: { createdAt: 'desc' }, take });
  }
}
