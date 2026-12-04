import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StockService } from './stock.service';

/** Tanggal & jam WIB (UTC+7) tanpa bergantung zona waktu server. */
export const wib = (d = new Date()) => { const x = new Date(d.getTime() + 7 * 3_600_000).toISOString(); return { date: x.slice(0, 10), hm: x.slice(11, 16) }; };

/**
 * Kunci nilai stok harian. Setiap menit dicek: kalau jam WIB sudah lewat cutoff (Global Settings `stock_cutoff_time`,
 * bawaan 20:00) dan cabang belum punya potret hari ini, potret Data Barang disimpan. Potret tidak pernah ditimpa,
 * jadi histori tanggal sebelumnya tetap sama walau stok berubah setelahnya.
 */
@Injectable()
export class StockSnapshotService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('StockSnapshot');
  private timer?: NodeJS.Timeout;
  private busy = false;
  constructor(private readonly prisma: PrismaService, private readonly stock: StockService) {}

  onModuleInit() { this.timer = setInterval(() => void this.tick(), 60_000); setTimeout(() => void this.tick(), 15_000); }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async cutoff(): Promise<string> {
    const s = await this.prisma.setting.findUnique({ where: { key: 'stock_cutoff_time' } });
    const v = String(s?.value ?? '20:00');
    return /^\d{2}:\d{2}$/.test(v) ? v : '20:00';
  }

  private async tick() {
    if (this.busy) return; this.busy = true;
    try {
      const now = wib(), cut = await this.cutoff();
      if (now.hm < cut) return;
      const branches = await this.prisma.branch.findMany({ where: { isActive: true }, select: { id: true } });
      const done = new Set((await this.prisma.stockSnapshot.findMany({ where: { date: now.date }, select: { branchId: true } })).map((x) => x.branchId));
      for (const b of branches.filter((x) => !done.has(x.id))) await this.lock(b.id, now.date, true);
    } catch (e) { this.log.error(`Gagal kunci stok: ${(e as Error).message}`); }
    finally { this.busy = false; }
  }

  /** Simpan potret satu cabang. Sudah ada → kembalikan yang lama (tidak ditimpa). */
  async lock(branchId: string, date = wib().date, auto = true) {
    const ex = await this.prisma.stockSnapshot.findUnique({ where: { date_branchId: { date, branchId } } });
    if (ex) return ex;
    const rows = await this.stock.list(branchId);
    const totals = { produk: rows.length, nilaiModal: rows.reduce((a, r) => a + r.onHand * r.modal, 0), nilaiJual: rows.reduce((a, r) => a + r.onHand * r.retail, 0) };
    try {
      const s = await this.prisma.stockSnapshot.create({ data: { date, branchId, auto, rows: rows as never, totals } });
      this.log.log(`Stok ${branchId} dikunci untuk ${date}`);
      return s;
    } catch { return this.prisma.stockSnapshot.findUniqueOrThrow({ where: { date_branchId: { date, branchId } } }); } // instance lain sudah menyimpan
  }
}
