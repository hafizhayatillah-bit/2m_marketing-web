'use client';
import { useEffect, useState } from 'react';
import { ItemCrud, ex } from '@/components/crud';
import { api } from '@/lib/api';
const TIER: [string, string][] = [['RETAIL', 'Harga Retail'], ['WARUNG', 'Harga Warung / Agen'], ['REKAN', 'Harga Rekan (modal + %)']];
const CAT: Record<string, string> = { RETAIL: 'KONSUMEN', WARUNG: 'WARUNG', REKAN: 'REKAN' };
export default function Page() {
  const [count, setCount] = useState<Record<string, number>>({});
  useEffect(() => { void api<{ category: string }[]>('/finance/customers').then((c) => { const m: Record<string, number> = {}; c.forEach((x) => { m[x.category] = (m[x.category] ?? 0) + 1; }); setCount(m); }).catch(() => undefined); }, []);
  return <ItemCrud kind="KATEGORI_KONSUMEN" title="Kategori Konsumen" desc="Menentukan harga yang dipakai pelanggan di kasir." nameLabel="Nama kategori"
    extra={[
      { k: 'deskripsi', l: 'Deskripsi', col: 'Deskripsi', type: 'textarea' },
      { k: 'priceTier', l: 'Harga digunakan', type: 'select', req: true, options: TIER, col: 'Harga digunakan', hint: 'Retail = tertinggi, Warung/Agen = terendah', render: (r) => { const t = String(ex(r).priceTier ?? 'RETAIL'), hi = t === 'RETAIL'; return <span className="pill" style={{ background: hi ? 'var(--warning-50)' : 'var(--success-50)', color: hi ? 'var(--warning)' : 'var(--success)' }}>{hi ? '↑' : '↓'} {TIER.find((x) => x[0] === t)?.[1]}</span>; } },
      { k: 'naik', l: 'Dapat ditingkatkan', type: 'bool', col: 'Dapat ditingkatkan', hint: 'Pelanggan bisa naik ke kategori berikutnya', render: (r) => (ex(r).naik ? 'Ya' : 'Tidak') },
      { k: 'order', l: 'Urutan', type: 'number', req: true, col: 'Urutan', num: true },
    ]}
    extraCols={[{ h: 'Pelanggan', num: true, v: (r) => <span className="pill st-on">{count[CAT[String(ex(r).priceTier ?? 'RETAIL')]] ?? 0}</span>, text: (r) => String(count[CAT[String(ex(r).priceTier ?? 'RETAIL')]] ?? 0) }]}
    sort={(a, b) => Number(ex(a).order ?? 0) - Number(ex(b).order ?? 0)} />;
}
