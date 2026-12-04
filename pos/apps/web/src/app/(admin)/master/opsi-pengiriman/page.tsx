'use client';
import { ItemCrud, ex } from '@/components/crud';
import { rp } from '@/lib/fmt';
export default function Page() {
  return <ItemCrud kind="OPSI_PENGIRIMAN" title="Opsi Pengiriman" desc="Pilihan pengambilan barang di transaksi."
    before={[{ k: 'code', l: 'Kode', col: 'Kode', req: true, render: (r) => <code>{String(ex(r).code ?? '')}</code> }]}
    extra={[{ k: 'deskripsi', l: 'Deskripsi', col: 'Deskripsi' }, { k: 'fee', l: 'Ongkos (Rp)', type: 'number', col: 'Ongkos', num: true, render: (r) => rp(Number(ex(r).fee ?? 0)) }, { k: 'order', l: 'Urutan', type: 'number', col: 'Urutan', num: true, req: true }]}
    sort={(a, b) => Number(ex(a).order ?? 0) - Number(ex(b).order ?? 0)} />;
}
