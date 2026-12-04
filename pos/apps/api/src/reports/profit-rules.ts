/** Hitungan laba (murni). Dipisah Konsumen vs Rekan; Laba Bersih = Laba Kotor - Pengeluaran + URM. */

export interface SaleLite {
  tier: 'KONSUMEN' | 'WARUNG' | 'REKAN';
  createdAt: Date;
  discount: number;
  status: 'SELESAI' | 'VOID';
  lines: { qty: number; unitPrice: number; unitCost: number; returnedQty: number }[];
}
export interface Bucket { trx: number; omzet: number; hpp: number; labaKotor: number }

const empty = (): Bucket => ({ trx: 0, omzet: 0, hpp: 0, labaKotor: 0 });

/** Omzet = (qty - retur) x harga - diskon. HPP = (qty - retur) x modal saat dijual. */
export function saleBucket(s: SaleLite): Bucket {
  if (s.status === 'VOID') return empty();
  let omzet = -s.discount, hpp = 0;
  for (const l of s.lines) {
    const net = l.qty - l.returnedQty;
    omzet += net * l.unitPrice;
    hpp += net * l.unitCost;
  }
  return { trx: 1, omzet, hpp, labaKotor: omzet - hpp };
}

const add = (a: Bucket, b: Bucket): Bucket => ({ trx: a.trx + b.trx, omzet: a.omzet + b.omzet, hpp: a.hpp + b.hpp, labaKotor: a.labaKotor + b.labaKotor });

export interface Summary {
  konsumen: Bucket; rekan: Bucket; total: Bucket;
  pengeluaran: number; urm: number;
  /** Pengeluaran dan URM hanya di Total. */
  labaBersih: number;
  marginPct: number;
}

export function summarize(sales: SaleLite[], pengeluaran: number, urm: number): Summary {
  let konsumen = empty(), rekan = empty();
  for (const s of sales) {
    const b = saleBucket(s);
    if (s.tier === 'REKAN') rekan = add(rekan, b); else konsumen = add(konsumen, b);
  }
  const total = add(konsumen, rekan);
  return { konsumen, rekan, total, pengeluaran, urm, labaBersih: total.labaKotor - pengeluaran + urm, marginPct: total.omzet > 0 ? Math.round((total.labaKotor / total.omzet) * 1000) / 10 : 0 };
}

/** Per hari (YYYY-MM-DD, zona Asia/Jakarta) untuk grafik. */
export function byDay(sales: SaleLite[]): { date: string; konsumen: number; rekan: number; omzet: number; kotor: number }[] {
  const m = new Map<string, { konsumen: number; rekan: number; omzet: number; kotor: number }>();
  for (const s of sales) {
    const day = new Date(s.createdAt.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
    const e = m.get(day) ?? { konsumen: 0, rekan: 0, omzet: 0, kotor: 0 };
    const b = saleBucket(s);
    if (s.tier === 'REKAN') e.rekan += b.labaKotor; else e.konsumen += b.labaKotor;
    e.omzet += b.omzet; e.kotor += b.labaKotor;
    m.set(day, e);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, ...v }));
}

/** Perubahan persen terhadap periode sebelumnya (null bila pembanding 0). */
export const changePct = (now: number, prev: number): number | null => (prev === 0 ? null : Math.round(((now - prev) / Math.abs(prev)) * 1000) / 10);

/** Produk laba rendah: margin di bawah ambang (persen). */
export function lowMargin(rows: { name: string; omzet: number; laba: number }[], thresholdPct: number) {
  return rows.filter((r) => r.omzet > 0 && (r.laba / r.omzet) * 100 < thresholdPct).sort((a, b) => a.laba / a.omzet - b.laba / b.omzet);
}
