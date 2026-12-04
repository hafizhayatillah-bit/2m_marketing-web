export const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID');
export const roundUp100 = (n: number) => Math.ceil(n / 100) * 100;
export const dateID = (d: string | Date) => new Date(d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });

export interface UnitRow {
  id?: string; unitName: string; conversion: number; costPrice: number;
  priceRetail: number; priceWarung: number; priceRekan: number; grosirMinQty: number; priceGrosir: number;
}
export type Tier = 'RETAIL' | 'WARUNG' | 'REKAN';

/** Cermin pricing.ts di API (server tetap penentu harga akhir). */
export function unitPrice(u: UnitRow, tier: Tier, qty: number, override?: number): number {
  if (tier === 'REKAN') {
    if (override !== undefined) return Math.max(override, u.costPrice);
    return u.priceRekan > 0 ? u.priceRekan : roundUp100(u.costPrice * 1.03);
  }
  if (u.grosirMinQty > 0 && qty >= u.grosirMinQty && u.priceGrosir > 0) return u.priceGrosir;
  return tier === 'WARUNG' && u.priceWarung > 0 ? u.priceWarung : u.priceRetail;
}
