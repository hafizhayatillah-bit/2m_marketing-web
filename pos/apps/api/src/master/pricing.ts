/** Logika harga & kode produk (murni, mudah dites). */

export type Tier = 'RETAIL' | 'WARUNG' | 'REKAN' | 'GROSIR';

export interface UnitPrice {
  costPrice: number;
  priceRetail: number;
  priceWarung: number;
  priceRekan: number;
  grosirMinQty: number;
  priceGrosir: number;
}

/** Pembulatan ke atas ke kelipatan Rp100. */
export function roundUp100(n: number): number {
  return Math.ceil(n / 100) * 100;
}

/** Harga Rekan bawaan = modal + 3%, dibulatkan ke atas Rp100. */
export function defaultRekanPrice(cost: number, marginPct = 3): number {
  return roundUp100(cost * (1 + marginPct / 100));
}

export interface PriceInput {
  unit: UnitPrice;
  tier: Tier;
  qty: number;
  /** override harga Rekan per item; tidak boleh di bawah modal */
  override?: number;
}

/** Harga satuan untuk kategori pelanggan & jumlah beli. Rekan tidak kena grosir. */
export function unitPriceFor({ unit, tier, qty, override }: PriceInput): number {
  if (tier === 'REKAN') {
    if (override !== undefined) {
      if (override < unit.costPrice) throw new Error('Harga rekan tidak boleh di bawah modal');
      return override;
    }
    return unit.priceRekan > 0 ? unit.priceRekan : defaultRekanPrice(unit.costPrice);
  }
  if (unit.grosirMinQty > 0 && qty >= unit.grosirMinQty && unit.priceGrosir > 0) return unit.priceGrosir;
  return tier === 'WARUNG' && unit.priceWarung > 0 ? unit.priceWarung : unit.priceRetail;
}

/** Kode otomatis: sub kategori (5) + satuan dasar (3) + urut (3). */
export function autoProductCode(subCode: string, unitCode: string, seq: number): string {
  if (!/^\d{5}$/.test(subCode)) throw new Error('Kode sub kategori harus 5 digit');
  const u = unitCode.toUpperCase();
  if (!/^[A-Z0-9]{3}$/.test(u)) throw new Error('Kode satuan harus 3 karakter');
  if (!Number.isInteger(seq) || seq < 1 || seq > 999) throw new Error('Urutan di luar batas');
  return `${subCode}${u}${String(seq).padStart(3, '0')}`;
}

/** Urutan berikutnya dari daftar kode yang sudah ada dengan awalan yang sama. */
export function nextSeq(existing: string[], prefix: string): number {
  let max = 0;
  for (const c of existing) {
    if (c.startsWith(prefix) && c.length === prefix.length + 3) {
      const n = Number(c.slice(prefix.length));
      if (Number.isInteger(n) && n > max) max = n;
    }
  }
  return max + 1;
}

/** Gabungkan harga khusus cabang ke satuan (kolom kosong = ikut pusat). */
export function withBranchPrice<U extends { unitName: string; priceRetail: number; priceWarung: number; priceRekan: number; grosirMinQty: number; priceGrosir: number }>(
  units: U[], ov: { unitName: string; priceRetail: number | null; priceWarung: number | null; priceRekan: number | null; grosirMinQty: number | null; priceGrosir: number | null }[],
): U[] {
  return units.map((u) => {
    const o = ov.find((x) => x.unitName.toLowerCase() === u.unitName.toLowerCase());
    if (!o) return u;
    return { ...u, priceRetail: o.priceRetail ?? u.priceRetail, priceWarung: o.priceWarung ?? u.priceWarung, priceRekan: o.priceRekan ?? u.priceRekan, grosirMinQty: o.grosirMinQty ?? u.grosirMinQty, priceGrosir: o.priceGrosir ?? u.priceGrosir };
  });
}
