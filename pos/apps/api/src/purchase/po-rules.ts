/** Aturan PO, hutang, dan URM (murni, tanpa database). */

export type PoStatus = 'DRAFT' | 'DIAJUKAN' | 'DISETUJUI' | 'DITOLAK' | 'DIBATALKAN' | 'SELESAI';

const FLOW: Record<PoStatus, PoStatus[]> = {
  DRAFT: ['DIAJUKAN', 'DIBATALKAN'],
  DIAJUKAN: ['DISETUJUI', 'DITOLAK', 'DIBATALKAN', 'DRAFT'], // DRAFT = ditarik kembali pembuat
  DISETUJUI: ['SELESAI', 'DIBATALKAN'],
  DITOLAK: ['DIAJUKAN', 'DRAFT'], // direvisi lalu diajukan ulang
  DIBATALKAN: [],
  SELESAI: [],
};
export const canTransition = (from: PoStatus, to: PoStatus) => FLOW[from].includes(to);

export interface Line { qty: number; unitCost: number; receivedQty: number; conversion: number }

export const lineTotal = (qty: number, unitCost: number) => qty * unitCost;
export const orderedTotal = (ls: Line[]) => ls.reduce((s, l) => s + lineTotal(l.qty, l.unitCost), 0);
export const receivedTotal = (ls: Line[]) => ls.reduce((s, l) => s + lineTotal(l.receivedQty, l.unitCost), 0);
export const isFullyReceived = (ls: Line[]) => ls.every((l) => l.receivedQty >= l.qty);

/** Jumlah yang masih boleh diterima untuk satu baris. */
export function receivable(l: Pick<Line, 'qty' | 'receivedQty'>, incoming: number): number {
  if (!Number.isInteger(incoming) || incoming <= 0) throw new Error('Jumlah diterima harus bilangan bulat > 0');
  if (l.receivedQty + incoming > l.qty) throw new Error('Jumlah diterima melebihi pesanan');
  return incoming;
}

/** Modal per satuan dasar (dibulatkan). */
export const baseCost = (unitCost: number, conversion: number) => Math.round(unitCost / conversion);

/** URM = (modal baru - modal lama) x stok lama. Positif = nilai persediaan naik. */
export const urm = (oldCost: number, newCost: number, stockOld: number) => (newCost - oldCost) * Math.max(0, stockOld);

/** Peringatan biaya naik >10% atau modal baru >= harga jual. */
export function costWarning(oldCost: number, newCost: number, sellPrice: number): 'NAIK_10' | 'DI_ATAS_HARGA_JUAL' | null {
  if (sellPrice > 0 && newCost >= sellPrice) return 'DI_ATAS_HARGA_JUAL';
  if (oldCost > 0 && newCost > oldCost * 1.1) return 'NAIK_10';
  return null;
}

export type PayableStatus = 'BELUM' | 'SEBAGIAN' | 'LUNAS';
export const payableStatus = (total: number, paid: number): PayableStatus => (paid >= total ? 'LUNAS' : paid > 0 ? 'SEBAGIAN' : 'BELUM');
export const outstanding = (total: number, paid: number) => Math.max(0, total - paid);

export function checkPayment(total: number, paid: number, amount: number) {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Nominal harus bilangan bulat > 0');
  if (amount > outstanding(total, paid)) throw new Error('Nominal melebihi sisa hutang');
}

export type Aging = 'BELUM_JATUH_TEMPO' | 'D0_30' | 'D31_60' | 'D61_90' | 'D90_PLUS';
/** Umur hutang dari tanggal jatuh tempo. */
export function aging(dueDate: Date | null, now: Date): Aging {
  if (!dueDate) return 'BELUM_JATUH_TEMPO';
  const days = Math.floor((now.getTime() - dueDate.getTime()) / 86_400_000);
  if (days <= 0) return 'BELUM_JATUH_TEMPO';
  if (days <= 30) return 'D0_30';
  if (days <= 60) return 'D31_60';
  if (days <= 90) return 'D61_90';
  return 'D90_PLUS';
}
