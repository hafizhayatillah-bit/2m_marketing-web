'use client';
import { ItemCrud } from '@/components/crud';
const KAT: [string, string][] = ['BUMN', 'Swasta', 'Syariah', 'Daerah', 'Asing'].map((k) => [k, k]);
export default function Page() {
  return <ItemCrud kind="BANK" title="Master Bank" desc="Daftar bank untuk rekening supplier dan cabang." nameLabel="Nama bank"
    before={[{ k: 'code', l: 'Kode bank', col: 'Kode bank', req: true, hint: 'Kode BI, 3 digit' }]}
    extra={[{ k: 'kategori', l: 'Kategori', col: 'Kategori', type: 'select', req: true, options: KAT, render: (r) => <span className="pill" style={{ background: 'var(--brand-50)', color: 'var(--brand)' }}>{String((r.extra as Record<string, unknown>)?.kategori ?? '-')}</span> }]}
    filter={{ l: 'Kategori', options: KAT, key: 'kategori' }}
    importRow={(x) => (!x.nama ? 'Nama kosong' : !/^\d{3}$/.test(x['kode bank'] ?? x.kode ?? '') ? 'Kode bank 3 digit' : !KAT.some(([k]) => k === x.kategori) ? 'Kategori harus BUMN/Swasta/Syariah/Daerah/Asing' : { name: x.nama, extra: { code: x['kode bank'] ?? x.kode, kategori: x.kategori } })} />;
}
