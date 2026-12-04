'use client';
import { ItemCrud } from '@/components/crud';
export default function Page() {
  return <ItemCrud kind="KATEGORI_PENGELUARAN" title="Kategori Pengeluaran" desc={'Kategori "Stok Tidak Layak Jual" dibuat sistem untuk penyesuaian stok rusak/kedaluwarsa/hilang.'} nameLabel="Nama kategori"
    extra={[{ k: 'deskripsi', l: 'Deskripsi', col: 'Deskripsi', type: 'textarea' }]} />;
}
