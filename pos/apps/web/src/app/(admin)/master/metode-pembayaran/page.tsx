'use client';
import { ItemCrud, ex } from '@/components/crud';
export default function Page() {
  return <ItemCrud kind="METODE_BAYAR" title="Metode Pembayaran" desc="Urutan menentukan posisi tombol di layar kasir."
    before={[{ k: 'code', l: 'Kode', col: 'Kode', req: true, hint: 'Huruf kecil tanpa spasi', render: (r) => <code>{String(ex(r).code ?? '')}</code> }]}
    extra={[{ k: 'deskripsi', l: 'Deskripsi', col: 'Deskripsi' }, { k: 'order', l: 'Urutan', type: 'number', col: 'Urutan', num: true, req: true }, { k: 'needsShift', l: 'Butuh shift buka (tunai)', type: 'select', options: [['Tidak', 'Tidak'], ['Ya', 'Ya']] }]}
    sort={(a, b) => Number(ex(a).order ?? 0) - Number(ex(b).order ?? 0)} />;
}
