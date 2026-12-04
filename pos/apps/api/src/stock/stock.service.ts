import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { canAccessBranch, type AccessUser } from '../common/access';
import { DEFAULT_ECOM_BUFFER, expiresAt, opnameDelta, wasteDelta, type Channel, type MovementType } from './stock-rules';

type Tx = Prisma.TransactionClient;

@Injectable()
export class StockService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService) {}

  /** Tiap menit lepas stok tertahan yang sudah kedaluwarsa. */
  onModuleInit() {
    this.timer = setInterval(() => {
      this.releaseExpired().catch((e: Error) => new Logger('Stock').error(`Gagal lepas tahan: ${e.message}`));
    }, 60_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  assertBranch(user: AccessUser, branchId: string) {
    if (!canAccessBranch(user, branchId)) throw new ForbiddenException('Tidak punya akses ke cabang ini');
  }

  /** Cabang yang dihitung: 'all' = semua cabang yang boleh dilihat user; selain itu satu cabang (dicek aksesnya). */
  async scope(user: AccessUser, branchId: string): Promise<string[]> {
    if (branchId !== 'all') { this.assertBranch(user, branchId); return [branchId]; }
    const rows = await this.prisma.branch.findMany({ where: { isActive: true }, select: { id: true } });
    return rows.map((r) => r.id).filter((id) => canAccessBranch(user, id));
  }

  /** Jumlahkan baris stok beberapa cabang per produk (stok, tertahan, tersedia, min, max). */
  static sum<T extends { id: string; onHand: number; reserved: number; available: number; min: number; max: number }>(lists: T[][]): T[] {
    const m = new Map<string, T>();
    for (const list of lists) for (const r of list) {
      const x = m.get(r.id);
      m.set(r.id, x ? { ...x, onHand: x.onHand + r.onHand, reserved: x.reserved + r.reserved, available: x.available + r.available, min: x.min + r.min, max: x.max + r.max } : { ...r });
    }
    return [...m.values()].sort((a, b) => String((a as { name?: string }).name).localeCompare(String((b as { name?: string }).name)));
  }

  async listMany(ids: string[], q?: string) {
    if (ids.length === 1) return this.list(ids[0]!, q);
    return StockService.sum(await Promise.all(ids.map((id) => this.list(id, q))));
  }

  async list(branchId: string, q?: string) {
    const products = await this.prisma.product.findMany({
      where: { isActive: true, ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { code: { contains: q } }] } : {}) },
      select: { id: true, code: true, name: true, baseUnit: true, subCategory: { select: { categoryId: true } }, units: { select: { unitName: true, conversion: true, costPrice: true, priceRetail: true } } },
      orderBy: { name: 'asc' },
      take: 500,
    });
    const bals = await this.prisma.stockBalance.findMany({ where: { branchId, productId: { in: products.map((p) => p.id) } } });
    const m = new Map(bals.map((b) => [b.productId, b]));
    const bp = await this.prisma.productBranchPrice.findMany({ where: { branchId, productId: { in: products.map((p) => p.id) } }, select: { productId: true, unitName: true, priceRetail: true } });
    const jual = (pid: string, u: { unitName: string; priceRetail: number }) => bp.find((x) => x.productId === pid && x.unitName.toLowerCase() === u.unitName.toLowerCase())?.priceRetail ?? u.priceRetail;
    return products.map(({ subCategory, units, ...p }) => {
      const b = m.get(p.id);
      const onHand = b?.onHand ?? 0, reserved = b?.reserved ?? 0;
      const base = units.find((u) => u.conversion === 1) ?? units[0];
      return { ...p, categoryId: subCategory?.categoryId ?? null, units: units.map((u) => ({ unitName: u.unitName, conversion: u.conversion, price: jual(p.id, u) })).sort((a, z) => a.conversion - z.conversion), modal: base?.costPrice ?? 0, retail: base ? jual(p.id, base) : 0, min: b?.minLevel ?? 0, max: b?.maxLevel ?? 0, onHand, reserved, available: onHand - reserved };
    });
  }

  history(branchId: string | string[], productId?: string) {
    return this.prisma.stockMovement.findMany({ where: { branchId: Array.isArray(branchId) ? { in: branchId } : branchId, ...(productId ? { productId } : {}) }, orderBy: { createdAt: 'desc' }, take: Array.isArray(branchId) ? 500 : 200 });
  }

  /** Ubah stok fisik. Tolak bila hasilnya di bawah jumlah yang sedang ditahan. */
  async move(tx: Tx, a: { branchId: string; productId: string; delta: number; type: MovementType; refType?: string; refId?: string; note?: string; userId?: string; force?: boolean }) {
    if (!Number.isInteger(a.delta) || a.delta === 0) throw new BadRequestException('Jumlah tidak valid');
    await tx.stockBalance.upsert({ where: { branchId_productId: { branchId: a.branchId, productId: a.productId } }, create: { branchId: a.branchId, productId: a.productId }, update: {} });
    // force = sinkron penjualan offline: barang sudah keluar di toko, jadi stok boleh minus (lalu ditandai).
    const n = a.force
      ? await tx.$executeRaw`UPDATE "StockBalance" SET "onHand" = "onHand" + ${a.delta}, "updatedAt" = now() WHERE "branchId" = ${a.branchId} AND "productId" = ${a.productId}`
      : await tx.$executeRaw`UPDATE "StockBalance" SET "onHand" = "onHand" + ${a.delta}, "updatedAt" = now()
      WHERE "branchId" = ${a.branchId} AND "productId" = ${a.productId} AND "onHand" + ${a.delta} >= "reserved"`;
    if (n === 0) throw new BadRequestException('Stok tidak cukup (sebagian sedang tertahan)');
    const bal = await tx.stockBalance.findUniqueOrThrow({ where: { branchId_productId: { branchId: a.branchId, productId: a.productId } } });
    await tx.stockMovement.create({ data: { branchId: a.branchId, productId: a.productId, type: a.type, qty: a.delta, balanceAfter: bal.onHand, refType: a.refType, refId: a.refId, note: a.note, userId: a.userId } });
    return bal;
  }

  /** Penyesuaian beberapa barang sekaligus (satu nomor ADJ). Rusak/Kedaluwarsa/Hilang = pengeluaran "Stok Tidak Layak Jual". */
  async adjustBatch(a: { branchId: string; lines: { productId: string; delta: number; reason: string }[]; note?: string; userId: string }) {
    const ym = new Date().toISOString().slice(0, 7).replace('-', '');
    const n = await this.prisma.stockMovement.findMany({ where: { refType: 'adjust', refId: { startsWith: `ADJ-${ym}-` } }, distinct: ['refId'], select: { refId: true } });
    const no = `ADJ-${ym}-${String(n.length + 1).padStart(3, '0')}`;
    const LOSS = ['Rusak', 'Kedaluwarsa', 'Hilang'];
    let loss = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const l of a.lines) {
        if (!l.delta) continue;
        const isLoss = l.delta < 0 && LOSS.includes(l.reason);
        await this.move(tx, { branchId: a.branchId, productId: l.productId, delta: l.delta, type: isLoss ? 'STOK_TIDAK_LAYAK' : 'PENYESUAIAN', refType: 'adjust', refId: no, note: `${l.reason}${a.note ? ` · ${a.note}` : ''}`, userId: a.userId });
        if (isLoss) {
          const base = await tx.productUnit.findFirst({ where: { productId: l.productId, conversion: 1 } });
          const amount = -l.delta * (base?.costPrice ?? 0);
          loss += amount;
          if (amount > 0) await tx.expense.create({ data: { branchId: a.branchId, category: 'Stok Tidak Layak Jual', amount, date: new Date(), note: `${no} · ${l.reason}`, source: 'STOK_TIDAK_LAYAK', refId: l.productId, userId: a.userId } });
        }
      }
    });
    return { no, loss };
  }

  /** Batalkan satu penyesuaian: gerakan kebalikan + tandai asal. */
  async reverse(movementId: string, userId: string) {
    const m = await this.prisma.stockMovement.findUnique({ where: { id: movementId } });
    if (!m || !['PENYESUAIAN', 'STOK_TIDAK_LAYAK'].includes(m.type)) throw new BadRequestException('Hanya penyesuaian yang bisa dibatalkan');
    if (m.reversed) throw new BadRequestException('Sudah dibatalkan');
    return this.prisma.$transaction(async (tx) => {
      await this.move(tx, { branchId: m.branchId, productId: m.productId, delta: -m.qty, type: 'PENYESUAIAN', refType: 'adjust', refId: `${m.refId ?? 'ADJ'}-BATAL`, note: `Pembatalan ${m.refId ?? ''}`, userId });
      return tx.stockMovement.update({ where: { id: movementId }, data: { reversed: true } });
    });
  }

  adjust(a: { branchId: string; productId: string; delta: number; note?: string; userId: string }) {
    return this.prisma.$transaction((tx) => this.move(tx, { ...a, type: 'PENYESUAIAN' }));
  }

  /** Stok tidak layak jual: mengurangi stok dan tercatat sebagai pengeluaran (fase keuangan). */
  waste(a: { branchId: string; productId: string; qty: number; note?: string; userId: string }) {
    return this.prisma.$transaction(async (tx) => {
      const bal = await this.move(tx, { branchId: a.branchId, productId: a.productId, delta: wasteDelta(a.qty), type: 'STOK_TIDAK_LAYAK', note: a.note, userId: a.userId });
      // Rusak/kedaluwarsa/hilang tercatat sebagai pengeluaran "Stok Tidak Layak Jual" senilai modal.
      const base = await tx.productUnit.findFirst({ where: { productId: a.productId, conversion: 1 } });
      const amount = a.qty * (base?.costPrice ?? 0);
      if (amount > 0) await tx.expense.create({ data: { branchId: a.branchId, category: 'Stok Tidak Layak Jual', amount, date: new Date(), note: a.note, source: 'STOK_TIDAK_LAYAK', refId: a.productId, userId: a.userId } });
      return bal;
    });
  }

  /** Finalisasi opname: setiap barang disesuaikan ke hasil hitung. */
  async opname(branchId: string, lines: { productId: string; counted: number }[], userId: string, note?: string) {
    return this.prisma.$transaction(async (tx) => {
      const out: { productId: string; delta: number }[] = [];
      for (const l of lines) {
        const cur = await tx.stockBalance.findUnique({ where: { branchId_productId: { branchId, productId: l.productId } } });
        const delta = opnameDelta(cur?.onHand ?? 0, l.counted);
        if (delta !== 0) await this.move(tx, { branchId, productId: l.productId, delta, type: 'OPNAME', note, userId });
        out.push({ productId: l.productId, delta });
      }
      return out;
    });
  }

  /** Transfer antar cabang: keluar dari asal, masuk ke tujuan, satu transaksi. */
  async transfer(from: string, to: string, productId: string, qty: number, userId: string, note?: string) {
    if (from === to) throw new BadRequestException('Cabang asal dan tujuan sama');
    if (!Number.isInteger(qty) || qty <= 0) throw new BadRequestException('Jumlah tidak valid');
    const refId = `TRF-${Date.now()}`;
    return this.prisma.$transaction(async (tx) => {
      await this.move(tx, { branchId: from, productId, delta: -qty, type: 'TRANSFER_KELUAR', refType: 'transfer', refId, note, userId });
      await this.move(tx, { branchId: to, productId, delta: qty, type: 'TRANSFER_MASUK', refType: 'transfer', refId, note, userId });
      return { refId };
    });
  }

  // ---- Stok tertahan (kasir/kiosk/toko online), aman diulang per `key` ----

  async reserve(a: { key: string; branchId: string; productId: string; qty: number; channel: Channel; ecomBuffer?: number; ttlMin?: number }) {
    if (!Number.isInteger(a.qty) || a.qty <= 0) throw new BadRequestException('Jumlah tidak valid');
    const buffer = a.channel === 'ECOMMERCE' ? (a.ecomBuffer ?? DEFAULT_ECOM_BUFFER) : 0;
    return this.prisma.$transaction(async (tx) => {
      const ex = await tx.stockReservation.findUnique({ where: { key: a.key } });
      if (ex) return ex; // sudah pernah: kembalikan yang sama
      await tx.stockBalance.upsert({ where: { branchId_productId: { branchId: a.branchId, productId: a.productId } }, create: { branchId: a.branchId, productId: a.productId }, update: {} });
      const n = await tx.$executeRaw`UPDATE "StockBalance" SET "reserved" = "reserved" + ${a.qty}, "updatedAt" = now()
        WHERE "branchId" = ${a.branchId} AND "productId" = ${a.productId} AND "onHand" - "reserved" - ${buffer} >= ${a.qty}`;
      if (n === 0) throw new BadRequestException('Stok tidak cukup');
      return tx.stockReservation.create({ data: { key: a.key, branchId: a.branchId, productId: a.productId, qty: a.qty, channel: a.channel, expiresAt: a.ttlMin ? new Date(Date.now() + a.ttlMin * 60_000) : expiresAt(new Date(), a.channel) } });
    });
  }

  /** Jual jadi: kurangi fisik dan lepas tahan. */
  commit(key: string, userId?: string, refId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.stockReservation.findUnique({ where: { key } });
      if (!r) throw new NotFoundException('Tahan stok tidak ditemukan');
      if (r.status !== 'HELD') return r;
      await tx.$executeRaw`UPDATE "StockBalance" SET "reserved" = "reserved" - ${r.qty}, "onHand" = "onHand" - ${r.qty}, "updatedAt" = now()
        WHERE "branchId" = ${r.branchId} AND "productId" = ${r.productId}`;
      const bal = await tx.stockBalance.findUniqueOrThrow({ where: { branchId_productId: { branchId: r.branchId, productId: r.productId } } });
      await tx.stockMovement.create({ data: { branchId: r.branchId, productId: r.productId, type: 'PENJUALAN', qty: -r.qty, balanceAfter: bal.onHand, refType: 'reservation', refId: refId ?? key, userId } });
      return tx.stockReservation.update({ where: { key }, data: { status: 'COMMITTED' } });
    });
  }

  release(key: string) {
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.stockReservation.findUnique({ where: { key } });
      if (!r) throw new NotFoundException('Tahan stok tidak ditemukan');
      if (r.status !== 'HELD') return r;
      await tx.$executeRaw`UPDATE "StockBalance" SET "reserved" = "reserved" - ${r.qty}, "updatedAt" = now()
        WHERE "branchId" = ${r.branchId} AND "productId" = ${r.productId}`;
      return tx.stockReservation.update({ where: { key }, data: { status: 'RELEASED' } });
    });
  }

  /** Dipanggil berkala: lepas tahan yang kedaluwarsa. */
  async releaseExpired(now = new Date()) {
    const rows = await this.prisma.stockReservation.findMany({ where: { status: 'HELD', expiresAt: { lt: now } }, select: { key: true }, take: 500 });
    for (const r of rows) await this.release(r.key);
    return rows.length;
  }
}
