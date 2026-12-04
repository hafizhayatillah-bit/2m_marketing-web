/** Aturan penjualan & shift (murni, tanpa database). */
import { roundUp100 } from '../master/pricing';

export type PayMethod = 'TUNAI' | 'QRIS' | 'TRANSFER' | 'PIUTANG';
export interface Pay { method: PayMethod; amount: number }

export const CASH_TOLERANCE = 5000;
export const DRAWER_LIMIT = 5_000_000;

export const lineTotal = (qty: number, unitPrice: number) => qty * unitPrice;
export const subtotalOf = (ls: { qty: number; unitPrice: number }[]) => ls.reduce((s, l) => s + lineTotal(l.qty, l.unitPrice), 0);

/** Total dibulatkan ke ATAS ke Rp100; selisihnya dicatat sebagai pembulatan. */
export function totalWithRounding(subtotal: number, discount = 0) {
  if (discount < 0 || discount > subtotal) throw new Error('Diskon tidak valid');
  const raw = subtotal - discount;
  const total = roundUp100(raw);
  return { total, rounding: total - raw };
}

/**
 * Validasi pembayaran. Kembalian hanya dari Tunai. Non-tunai harus pas.
 * Piutang butuh pelanggan dan boleh menutup sisa.
 */
export function settle(total: number, pays: Pay[], hasCustomer: boolean) {
  if (pays.length === 0) throw new Error('Metode pembayaran wajib');
  if (pays.some((p) => !Number.isInteger(p.amount) || p.amount <= 0)) throw new Error('Nominal bayar tidak valid');
  const sum = (m?: PayMethod) => pays.filter((p) => !m || p.method === m).reduce((s, p) => s + p.amount, 0);
  const tunai = sum('TUNAI'), nonCash = sum('QRIS') + sum('TRANSFER'), piutang = sum('PIUTANG');
  if (piutang > 0 && !hasCustomer) throw new Error('Piutang wajib memilih pelanggan');
  const received = tunai + nonCash + piutang;
  if (received < total) throw new Error('Pembayaran kurang');
  const change = received - total;
  if (change > tunai) throw new Error('Kembalian hanya dari pembayaran tunai');
  return { change, cashKept: tunai - change, piutang };
}

export interface CreditCheck { limit: number; outstanding: number; hasOverdue: boolean }
/** Piutang diblokir bila melewati limit atau ada tagihan lewat jatuh tempo. */
export function creditAllowed(c: CreditCheck, newDebt: number): { ok: boolean; reason?: string } {
  if (c.hasOverdue) return { ok: false, reason: 'Ada tagihan lewat jatuh tempo' };
  if (c.outstanding + newDebt > c.limit) return { ok: false, reason: 'Melebihi limit kredit' };
  return { ok: true };
}

export interface ShiftFlow { openingCash: number; cashSales: number; cashIn: number; cashOut: number; deposit: number; cashRefunds: number }
/** Kas yang seharusnya ada di laci. */
export const expectedCash = (f: ShiftFlow) => f.openingCash + f.cashSales + f.cashIn - f.cashOut - f.deposit - f.cashRefunds;

export function closeDiff(expected: number, counted: number, tolerance = CASH_TOLERANCE) {
  const diff = counted - expected;
  return { diff, needsReason: Math.abs(diff) > tolerance };
}

/** Retur tunai butuh shift buka; Transfer/QRIS tidak. */
export function canRefund(method: PayMethod, shiftOpen: boolean): boolean {
  if (method === 'PIUTANG') return false;
  return method === 'TUNAI' ? shiftOpen : true;
}

export const invoiceNo = (branchCode: string, d: Date, seq: number) =>
  `INV-${branchCode}-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${String(seq).padStart(4, '0')}`;
export const offlineNo = (terminal: string, seq: number) => `OFL-${terminal}-${String(seq).padStart(4, '0')}`;
