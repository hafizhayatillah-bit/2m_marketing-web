/** Aturan import Excel (murni): baca baris, validasi, kembalikan item valid + daftar error per baris. */
import { defaultRekanPrice } from '../master/pricing';

export interface RowError { row: number; message: string }

export const PRODUCT_HEADERS = ['Kode', 'Nama', 'Kode Sub Kategori', 'Satuan Dasar', 'Barcode', 'Satuan', 'Isi (satuan dasar)', 'Modal', 'Harga Retail', 'Harga Warung/Agen', 'Harga Rekan', 'Grosir Min. Beli', 'Harga Grosir'] as const;
export const STOCK_HEADERS = ['Kode', 'Nama (info)', 'Stok Fisik'] as const;
export const CUSTOMER_HEADERS = ['Nama', 'No. HP', 'Kategori (Konsumen/Warung/Rekan)', 'Limit Kredit', 'Tempo (hari)'] as const;

const norm = (s: unknown) => String(s ?? '').trim();

/** Angka bulat >= 0 dari sel Excel: 14000, "14.000", "Rp 14.000". null bila tidak valid. */
export function toInt(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 ? v : null;
  const s = String(v).trim().replace(/^rp\.?\s*/i, '').replace(/\./g, '');
  if (!/^\d+$/.test(s)) return null;
  return Number(s);
}

export interface ProductUnitImport { unitName: string; conversion: number; costPrice: number; priceRetail: number; priceWarung: number; priceRekan: number; grosirMinQty: number; priceGrosir: number }
export interface ProductImport { code: string; name: string; subCode: string; baseUnit: string; barcode?: string; units: ProductUnitImport[] }

/** Baris pertama = header (dilewati). Satu produk bisa punya beberapa baris (satu per satuan), dikelompokkan lewat Kode. */
export function parseProducts(rows: unknown[][]): { items: ProductImport[]; errors: RowError[] } {
  const errors: RowError[] = [];
  const map = new Map<string, ProductImport>();
  rows.slice(1).forEach((r, i) => {
    const row = i + 2;
    if (r.every((c) => norm(c) === '')) return;
    const [code, name, sub, base, barcode, unit, conv, cost, retail, warung, rekan, gMin, gPrice] = r;
    const bad = (m: string) => errors.push({ row, message: m });
    if (!norm(code)) return bad('Kode wajib diisi');
    if (!norm(name)) return bad('Nama wajib diisi');
    if (!/^\d{5}$/.test(norm(sub))) return bad('Kode Sub Kategori harus 5 digit');
    if (!norm(base)) return bad('Satuan Dasar wajib diisi');
    const unitName = norm(unit) || norm(base);
    const nums = { conversion: toInt(conv === '' || conv == null ? 1 : conv), costPrice: toInt(cost), priceRetail: toInt(retail), priceWarung: toInt(warung), priceRekan: toInt(rekan), grosirMinQty: toInt(gMin), priceGrosir: toInt(gPrice) };
    for (const [k, v] of Object.entries(nums)) if (v === null) return bad(`Kolom ${k} harus angka bulat >= 0`);
    const n = nums as Record<keyof typeof nums, number>;
    if (n.conversion < 1) return bad('Isi minimal 1');
    if (unitName.toLowerCase() === norm(base).toLowerCase() && n.conversion !== 1) return bad('Satuan dasar harus berisi 1');
    if (n.grosirMinQty > 0 && n.priceGrosir <= 0) return bad('Harga grosir wajib diisi bila ada minimal beli');
    const rekanPrice = n.priceRekan > 0 ? n.priceRekan : defaultRekanPrice(n.costPrice);
    if (rekanPrice < n.costPrice) return bad('Harga Rekan di bawah modal');
    const key = norm(code);
    let p = map.get(key);
    if (!p) { p = { code: key, name: norm(name), subCode: norm(sub), baseUnit: norm(base), barcode: norm(barcode) || undefined, units: [] }; map.set(key, p); }
    else if (p.name !== norm(name) || p.baseUnit.toLowerCase() !== norm(base).toLowerCase() || p.subCode !== norm(sub)) return bad(`Data produk ${key} tidak konsisten antar baris`);
    if (p.units.some((u) => u.unitName.toLowerCase() === unitName.toLowerCase())) return bad(`Satuan ${unitName} ganda untuk ${key}`);
    p.units.push({ unitName, conversion: n.conversion, costPrice: n.costPrice, priceRetail: n.priceRetail, priceWarung: n.priceWarung, priceRekan: rekanPrice, grosirMinQty: n.grosirMinQty, priceGrosir: n.priceGrosir });
  });
  for (const p of map.values()) if (!p.units.some((u) => u.unitName.toLowerCase() === p.baseUnit.toLowerCase())) errors.push({ row: 0, message: `Produk ${p.code}: baris satuan dasar (${p.baseUnit}) tidak ada` });
  return { items: [...map.values()], errors };
}

export function parseStock(rows: unknown[][]): { items: { code: string; qty: number }[]; errors: RowError[] } {
  const errors: RowError[] = [], items: { code: string; qty: number }[] = [], seen = new Set<string>();
  rows.slice(1).forEach((r, i) => {
    if (r.every((c) => norm(c) === '')) return;
    const row = i + 2, code = norm(r[0]), qty = toInt(r[2]);
    if (!code) return errors.push({ row, message: 'Kode wajib diisi' });
    if (qty === null) return errors.push({ row, message: 'Stok Fisik harus bilangan bulat >= 0' });
    if (seen.has(code)) return errors.push({ row, message: `Kode ${code} ganda` });
    seen.add(code); items.push({ code, qty });
  });
  return { items, errors };
}

const CAT: Record<string, 'KONSUMEN' | 'WARUNG' | 'REKAN'> = { konsumen: 'KONSUMEN', retail: 'KONSUMEN', warung: 'WARUNG', agen: 'WARUNG', rekan: 'REKAN' };
export interface CustomerImport { name: string; phone?: string; category: 'KONSUMEN' | 'WARUNG' | 'REKAN'; creditLimit: number; dueDays: number }
export function parseCustomers(rows: unknown[][]): { items: CustomerImport[]; errors: RowError[] } {
  const errors: RowError[] = [], items: CustomerImport[] = [], phones = new Set<string>();
  rows.slice(1).forEach((r, i) => {
    if (r.every((c) => norm(c) === '')) return;
    const row = i + 2, name = norm(r[0]), phone = norm(r[1]).replace(/\D/g, '');
    const cat = CAT[norm(r[2]).toLowerCase() || 'konsumen'], limit = toInt(r[3]), due = toInt(r[4]);
    if (!name) return errors.push({ row, message: 'Nama wajib diisi' });
    if (phone && !/^\d{8,15}$/.test(phone)) return errors.push({ row, message: 'No. HP harus 8-15 digit' });
    if (phone && phones.has(phone)) return errors.push({ row, message: `No. HP ${phone} ganda di file` });
    if (!cat) return errors.push({ row, message: 'Kategori harus Konsumen, Warung, atau Rekan' });
    if (limit === null || due === null) return errors.push({ row, message: 'Limit/Tempo harus angka bulat >= 0' });
    if (phone) phones.add(phone);
    items.push({ name, phone: phone || undefined, category: cat, creditLimit: limit, dueDays: due });
  });
  return { items, errors };
}
