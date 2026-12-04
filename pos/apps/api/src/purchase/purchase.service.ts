import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StockService } from '../stock/stock.service';
import { canAccessBranch, type AccessUser } from '../common/access';
import { aging, baseCost, canTransition, checkPayment, isFullyReceived, outstanding, payableStatus, receivable, receivedTotal, urm, orderedTotal, type PoStatus } from './po-rules';

export interface NewLine { productId: string; unitName: string; qty: number; unitCost: number; sellPrice?: number; note?: string }
export interface PoHead { branchId: string; supplierId?: string; fromBranchId?: string; dueDays: number; note?: string; poDate?: Date; expectedAt?: Date; contact?: string; address?: string; lines: NewLine[] }

@Injectable()
export class PurchaseService {
  constructor(private readonly prisma: PrismaService, private readonly stock: StockService) {}

  private async get(id: string) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id }, include: { lines: true, payable: true } });
    if (!po) throw new NotFoundException('PO tidak ditemukan');
    return po;
  }
  private guardBranch(user: AccessUser, branchId: string) {
    if (!canAccessBranch(user, branchId)) throw new ForbiddenException('Tidak punya akses ke cabang ini');
  }
  /** Riwayat PO (preview: daftar waktu · siapa · apa). */
  private async log(id: string, by: string, what: string) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id }, select: { log: true } });
    const list = Array.isArray(po?.log) ? (po!.log as unknown[]) : [];
    await this.prisma.purchaseOrder.update({ where: { id }, data: { log: [...list, { t: new Date().toISOString(), by, what }] as never } });
  }
  /** Harga jual di PO selalu dari Master Barang (harga cabang bila ada) — tidak bisa diisi manual. */
  private async lines(b: { branchId: string; lines: NewLine[] }) {
    const ids = b.lines.map((l) => l.productId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Barang yang sama tidak boleh dipilih dua kali dalam satu PO');
    const prods = await this.prisma.productUnit.findMany({ where: { productId: { in: ids } } });
    const bp = await this.prisma.productBranchPrice.findMany({ where: { branchId: b.branchId, productId: { in: ids } }, select: { productId: true, unitName: true, priceRetail: true } });
    return b.lines.map((l) => {
      const pu = prods.find((p) => p.productId === l.productId && p.unitName.toLowerCase() === l.unitName.toLowerCase());
      if (!pu) throw new BadRequestException(`Satuan ${l.unitName} tidak ada pada barang`);
      return { productId: l.productId, unitName: pu.unitName, conversion: pu.conversion, qty: l.qty, unitCost: l.unitCost, sellPrice: bp.find((x) => x.productId === l.productId && x.unitName.toLowerCase() === pu.unitName.toLowerCase())?.priceRetail ?? pu.priceRetail, note: l.note };
    });
  }

  /** Ubah PO Draft/Ditolak (revisi). */
  async edit(user: AccessUser & { name?: string }, id: string, b: PoHead) {
    const po = await this.get(id);
    this.guardBranch(user, po.branchId);
    if (!['DRAFT', 'DITOLAK'].includes(po.status)) throw new BadRequestException('Hanya draft atau PO ditolak yang bisa diubah');
    const lines = await this.lines(b);
    await this.prisma.$transaction(async (tx) => {
      await tx.purchaseOrderLine.deleteMany({ where: { poId: id } });
      await tx.purchaseOrder.update({ where: { id }, data: { branchId: b.branchId, supplierId: b.supplierId, fromBranchId: b.fromBranchId ?? null, dueDays: b.dueDays, note: b.note, poDate: b.poDate, expectedAt: b.expectedAt, contact: b.contact, address: b.address, status: 'DRAFT', lines: { create: lines } } });
    });
    await this.log(id, user.name ?? user.id, po.status === 'DITOLAK' ? 'Direvisi' : 'Diubah');
    return this.get(id);
  }
  async remove(user: AccessUser, id: string) {
    const po = await this.get(id);
    this.guardBranch(user, po.branchId);
    if (po.status !== 'DRAFT') throw new BadRequestException('Hanya draft yang bisa dihapus');
    await this.prisma.purchaseOrder.delete({ where: { id } });
    return { ok: true };
  }
  async withdraw(user: AccessUser & { name?: string }, id: string) {
    const po = await this.get(id);
    this.guardBranch(user, po.branchId);
    this.to(po, 'DRAFT');
    await this.prisma.purchaseOrder.update({ where: { id }, data: { status: 'DRAFT' } });
    await this.log(id, user.name ?? user.id, 'Ditarik kembali ke draft');
    return this.get(id);
  }

  private to(po: { status: string }, next: PoStatus) {
    if (!canTransition(po.status as PoStatus, next)) throw new BadRequestException(`PO berstatus ${po.status} tidak bisa menjadi ${next}`);
  }

  async list(user: AccessUser, branchId?: string, status?: string) {
    if (branchId) this.guardBranch(user, branchId);
    return this.prisma.purchaseOrder.findMany({
      where: { ...(branchId ? { branchId } : user.role === 'SUPERADMIN' || user.allBranches ? {} : { branchId: { in: user.branchIds } }), ...(status ? { status: status as PoStatus } : {}) },
      include: { lines: true, payable: true },
      orderBy: { createdAt: 'desc' },
      take: 300,
    }).then((l) => this.enrich(l));
  }
  async detail(id: string) {
    const [po] = await this.enrich([await this.get(id)]);
    const urms = await this.prisma.urmEntry.findMany({ where: { poId: id } });
    return { ...po!, urm: urms.map((u) => ({ productId: u.productId, oldCost: u.oldCost, newCost: u.newCost, amount: u.amount })) };
  }
  private async enrich<T extends { supplierId: string | null; fromBranchId: string | null; createdById: string; lines: { productId: string }[] }>(list: T[]) {
    const pids = [...new Set(list.flatMap((p) => p.lines.map((l) => l.productId)))];
    const [prods, sups, brs, users] = await Promise.all([
      this.prisma.product.findMany({ where: { id: { in: pids } }, select: { id: true, name: true, code: true } }),
      this.prisma.supplier.findMany({ where: { id: { in: list.map((p) => p.supplierId).filter(Boolean) as string[] } }, select: { id: true, name: true, phone: true, address: true } }),
      this.prisma.branch.findMany({ select: { id: true, name: true } }),
      this.prisma.user.findMany({ where: { id: { in: list.map((p) => p.createdById) } }, select: { id: true, name: true } }),
    ]);
    const pm = new Map(prods.map((p) => [p.id, p])), sm = new Map(sups.map((x) => [x.id, x])), bm = new Map(brs.map((x) => [x.id, x.name])), um = new Map(users.map((x) => [x.id, x.name]));
    return list.map((p) => ({ ...p, supplier: p.supplierId ? sm.get(p.supplierId) ?? null : null, fromBranchName: p.fromBranchId ? bm.get(p.fromBranchId) ?? null : null, createdBy: um.get(p.createdById) ?? '-', lines: p.lines.map((l) => ({ ...l, name: pm.get(l.productId)?.name ?? l.productId, code: pm.get(l.productId)?.code ?? '' })) }));
  }

  async create(user: AccessUser & { name?: string }, b: PoHead) {
    this.guardBranch(user, b.branchId);
    if (!b.supplierId && !b.fromBranchId) throw new BadRequestException('Pilih supplier atau cabang asal');
    if (b.fromBranchId && b.fromBranchId === b.branchId) throw new BadRequestException('Cabang asal sama dengan cabang pemesan');
    const lines = await this.lines(b);
    const ym = new Date().toISOString().slice(0, 7).replace('-', '');
    const br = await this.prisma.branch.findUnique({ where: { id: b.branchId }, select: { code: true } });
    const prefix = `PO-${br?.code ?? 'X'}-${ym}-`;
    const n = await this.prisma.purchaseOrder.count({ where: { number: { startsWith: prefix } } });
    return this.prisma.purchaseOrder.create({
      data: { number: `${prefix}${String(n + 1).padStart(3, '0')}`, branchId: b.branchId, supplierId: b.supplierId, fromBranchId: b.fromBranchId, dueDays: b.dueDays, note: b.note, poDate: b.poDate, expectedAt: b.expectedAt, contact: b.contact, address: b.address, createdById: user.id, lines: { create: lines }, log: [{ t: new Date().toISOString(), by: user.name ?? user.id, what: 'Dibuat (draft)' }] as never },
      include: { lines: true },
    });
  }

  async submit(user: AccessUser, id: string) {
    const po = await this.get(id);
    this.guardBranch(user, po.branchId);
    this.to(po, 'DIAJUKAN');
    const r = await this.prisma.purchaseOrder.update({ where: { id }, data: { status: 'DIAJUKAN', rejectReason: null } });
    await this.log(id, (user as { name?: string }).name ?? user.id, 'Diajukan ke Superadmin');
    return r;
  }

  /** Superadmin menyetujui. Hutang BELUM dibuat — baru tercatat saat stok dirilis. */
  async approve(user: AccessUser, id: string) {
    const po = await this.get(id);
    this.to(po, 'DISETUJUI');
    const r = await this.prisma.purchaseOrder.update({ where: { id }, data: { status: 'DISETUJUI', approvedById: user.id, approvedAt: new Date() } });
    await this.log(id, (user as { name?: string }).name ?? user.id, 'Disetujui');
    return r;
  }

  async reject(id: string, reason: string) {
    const po = await this.get(id);
    this.to(po, 'DITOLAK');
    const r = await this.prisma.purchaseOrder.update({ where: { id }, data: { status: 'DITOLAK', rejectReason: reason } });
    await this.log(id, 'Superadmin', `Ditolak: ${reason}`);
    return r;
  }

  async cancel(user: AccessUser, id: string) {
    const po = await this.get(id);
    this.to(po, 'DIBATALKAN');
    if (po.status !== 'DISETUJUI') this.guardBranch(user, po.branchId);
    return this.prisma.$transaction(async (tx) => {
      // PO disetujui yang dibatalkan: hutang ikut dibatalkan hanya bila belum ada pembayaran
      if (po.lines.some((l) => l.receivedQty > 0)) throw new BadRequestException('Sebagian stok sudah dirilis; gunakan "tutup kekurangan" saat rilis stok');
      if (po.payable) {
        if (po.payable.paid > 0) throw new BadRequestException('Hutang sudah dibayar sebagian; batalkan pembayaran dulu');
        await tx.payable.delete({ where: { poId: id } });
      }
      return tx.purchaseOrder.update({ where: { id }, data: { status: 'DIBATALKAN' } });
    }).then(async (r) => { await this.log(id, (user as { name?: string }).name ?? user.id, 'Dibatalkan'); return r; });
  }

  /**
   * Rilis stok: catat barang datang. Supplier: stok +, modal baru, URM, hutang ikut qty diterima.
   * Antar cabang: stok cabang asal berkurang. closeShort = sisa pesanan dibatalkan (PO selesai).
   */
  async receive(user: AccessUser, id: string, items: { lineId: string; qty: number }[], closeShort: boolean) {
    const po = await this.get(id);
    this.guardBranch(user, po.branchId);
    if (po.status !== 'DISETUJUI') throw new BadRequestException('Hanya PO yang disetujui yang bisa dirilis');
    return this.prisma.$transaction(async (tx) => {
      for (const it of items.filter((i) => i.qty > 0)) {
        const line = po.lines.find((l) => l.id === it.lineId);
        if (!line) throw new BadRequestException('Baris PO tidak ditemukan');
        try { receivable(line, it.qty); } catch (e) { throw new BadRequestException((e as Error).message); }
        const baseQty = it.qty * line.conversion;
        if (po.fromBranchId) {
          await this.stock.move(tx, { branchId: po.fromBranchId, productId: line.productId, delta: -baseQty, type: 'TRANSFER_KELUAR', refType: 'po', refId: po.number, userId: user.id });
          await this.stock.move(tx, { branchId: po.branchId, productId: line.productId, delta: baseQty, type: 'TRANSFER_MASUK', refType: 'po', refId: po.number, userId: user.id });
        } else {
          const bal = await tx.stockBalance.findUnique({ where: { branchId_productId: { branchId: po.branchId, productId: line.productId } } });
          const stockOld = bal?.onHand ?? 0;
          const units = await tx.productUnit.findMany({ where: { productId: line.productId } });
          const base = units.find((u) => u.conversion === 1);
          const oldCost = base?.costPrice ?? 0;
          const newCost = baseCost(line.unitCost, line.conversion);
          await this.stock.move(tx, { branchId: po.branchId, productId: line.productId, delta: baseQty, type: 'PEMBELIAN', refType: 'po', refId: po.number, userId: user.id });
          if (newCost !== oldCost) {
            await tx.urmEntry.create({ data: { branchId: po.branchId, productId: line.productId, poId: po.id, oldCost, newCost, stockOld, amount: urm(oldCost, newCost, stockOld) } });
            // modal semua satuan barang mengikuti modal dasar baru
            for (const u of units) await tx.productUnit.update({ where: { id: u.id }, data: { costPrice: newCost * u.conversion } });
          }
        }
        await tx.purchaseOrderLine.update({ where: { id: line.id }, data: { receivedQty: { increment: it.qty } } });
      }
      const lines = await tx.purchaseOrderLine.findMany({ where: { poId: id } });
      const done = isFullyReceived(lines) || closeShort;
      // Hutang dicatat saat stok dirilis, sebesar nilai barang yang benar-benar diterima.
      if (po.supplierId && !po.fromBranchId) {
        const recv = receivedTotal(lines);
        if (po.payable) {
          const total = Math.max(recv, po.payable.paid);
          await tx.payable.update({ where: { poId: id }, data: { total, status: payableStatus(total, po.payable.paid) } });
        } else if (recv > 0) {
          const due = po.dueDays > 0 ? new Date(Date.now() + po.dueDays * 86_400_000) : null;
          await tx.payable.create({ data: { poId: id, branchId: po.branchId, supplierId: po.supplierId, total: recv, dueDate: due } });
        }
      }
      return tx.purchaseOrder.update({ where: { id }, data: { status: done ? 'SELESAI' : 'DISETUJUI' }, include: { lines: true, payable: true } });
    }).then(async (r) => { await this.log(id, (user as { name?: string }).name ?? user.id, `Stok dirilis · hutang ${(r.payable?.total ?? 0).toLocaleString('id-ID')}${r.status === 'SELESAI' ? ' · PO selesai' : ''}`); return r; });
  }

  // ---- Hutang ----

  async payables(user: AccessUser, branchId?: string) {
    if (branchId) this.guardBranch(user, branchId);
    const rows = await this.prisma.payable.findMany({
      where: branchId ? { branchId } : user.role === 'SUPERADMIN' || user.allBranches ? {} : { branchId: { in: user.branchIds } },
      include: { payments: { where: { voided: false } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const now = new Date();
    const pos = new Map((await this.prisma.purchaseOrder.findMany({ where: { id: { in: rows.map((r) => r.poId) } }, include: { lines: true } })).map((p) => [p.id, p]));
    const sups = new Map((await this.prisma.supplier.findMany({ where: { id: { in: rows.map((r) => r.supplierId) } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    const users = new Map((await this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => r.payments.map((x) => x.userId)))] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    return rows.map((r) => {
      const po = pos.get(r.poId);
      const awal = po ? orderedTotal(po.lines) : r.total;
      const pays = [...r.payments].sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime());
      return { ...r, payments: pays.map((x) => ({ ...x, by: users.get(x.userId) ?? '-' })), poNumber: po?.number ?? '-', supplierName: sups.get(r.supplierId) ?? '-', debtDate: po?.approvedAt ?? r.createdAt, awal, adj: r.total - awal,
        paidOffAt: r.status === 'LUNAS' && pays.length ? pays[pays.length - 1]!.paidAt : null, outstanding: outstanding(r.total, r.paid), aging: r.status === 'LUNAS' ? null : aging(r.dueDate, now) };
    });
  }

  async pay(user: AccessUser, payableId: string, amount: number, paidAt: Date, note?: string, method?: string, bank?: string) {
    return this.prisma.$transaction(async (tx) => {
      const p = await tx.payable.findUnique({ where: { id: payableId } });
      if (!p) throw new NotFoundException('Hutang tidak ditemukan');
      this.guardBranch(user, p.branchId);
      try { checkPayment(p.total, p.paid, amount); } catch (e) { throw new BadRequestException((e as Error).message); }
      await tx.payablePayment.create({ data: { payableId, amount, paidAt, note, method: method ?? 'Transfer Bank', bank, userId: user.id } });
      const paid = p.paid + amount;
      return tx.payable.update({ where: { id: payableId }, data: { paid, status: payableStatus(p.total, paid) } });
    });
  }

  /** Batalkan satu pembayaran (void): saldo kembali. */
  async voidPayment(user: AccessUser, paymentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const pay = await tx.payablePayment.findUnique({ where: { id: paymentId }, include: { payable: true } });
      if (!pay || pay.voided) throw new NotFoundException('Pembayaran tidak ditemukan');
      this.guardBranch(user, pay.payable.branchId);
      await tx.payablePayment.update({ where: { id: paymentId }, data: { voided: true } });
      const paid = pay.payable.paid - pay.amount;
      return tx.payable.update({ where: { id: pay.payableId }, data: { paid, status: payableStatus(pay.payable.total, paid) } });
    });
  }

  urmReport(user: AccessUser, branchId: string, from: Date, to: Date) {
    this.guardBranch(user, branchId);
    return this.prisma.urmEntry.findMany({ where: { branchId, createdAt: { gte: from, lte: to } }, orderBy: { createdAt: 'desc' }, take: 500 });
  }
}
