/* Aturan tampilan stok preview final: status warna & format qty multi satuan. */
export type StState = 'ok' | 'low' | 'out';
export const stState = (available: number, min: number): StState => (available <= 0 ? 'out' : available < min ? 'low' : 'ok');
export const ST_LABEL: Record<StState, [string, string]> = { ok: ['Aman', 'st-on'], low: ['Menipis', 'st-arc'], out: ['Habis', 'st-red'] };
export const n0 = (n: number) => Math.round(n).toLocaleString('id-ID');
/** 27 pcs dengan dus=24 → "1 dus 3 pcs". */
export function fmtQty(units: { unitName: string; conversion: number }[], qty: number): string {
  if (!units.length) return n0(qty);
  const us = [...units].sort((a, b) => b.conversion - a.conversion);
  let rest = Math.abs(qty); const parts: string[] = [];
  for (const u of us) { const k = Math.floor(rest / u.conversion); if (k > 0 || (u.conversion === 1 && parts.length === 0)) { parts.push(`${n0(k)} ${u.unitName.toLowerCase()}`); rest -= k * u.conversion; } }
  return (qty < 0 ? '−' : '') + parts.join(' ');
}
export interface StockRow { id: string; code: string; name: string; baseUnit: string; categoryId: string | null; units: { unitName: string; conversion: number; price?: number }[]; modal: number; retail: number; min: number; max: number; onHand: number; reserved: number; available: number }
