'use client';
import { useEffect, useState } from 'react';
import { Crud, s } from '@/components/crud';
import { api } from '@/lib/api';
interface Cat { id: string; code: string | null; name: string; isActive: boolean }
export default function Page() {
  const [cats, setCats] = useState<Cat[]>([]);
  useEffect(() => { void api<Cat[]>('/master/categories').then(setCats); }, []);
  const catName = (id: unknown) => cats.find((c) => c.id === id)?.name ?? '-';
  return <Crud title="Sub Kategori Barang" desc="Kode dibuat otomatis dari kode kategori + 2 digit, contoh Beras 101 → 10108." list="/master/sub-categories" create="/master/sub-categories" update={(id) => `/master/sub-categories/${id}`} del={(id) => `/master/sub-categories/${id}/delete`}
    cols={[
      { h: 'Kode', v: (r) => s(r.code), text: (r) => s(r.code) },
      { h: 'Nama sub kategori', v: (r) => <b>{s(r.name)}</b>, text: (r) => s(r.name) },
      { h: 'Kategori', v: (r) => catName(r.categoryId), text: (r) => catName(r.categoryId) },
      { h: 'Deskripsi', v: (r) => s(r.description), text: (r) => s(r.description) },
    ]}
    fields={[{ k: 'code', l: 'Kode', auto: true }, { k: 'categoryId', l: 'Kategori', type: 'select', req: true, lockEdit: true, options: [['', 'Pilih kategori…'], ...cats.filter((c) => c.isActive).map((c) => [c.id, c.name] as [string, string])] }, { k: 'name', l: 'Nama sub kategori', req: true }, { k: 'description', l: 'Deskripsi', type: 'textarea' }]}
    autoLabel={(v) => { const c = cats.find((x) => x.id === v.categoryId); return c ? `${c.code}xx · otomatis setelah simpan` : 'Otomatis setelah pilih kategori'; }}
    filter={{ l: 'Kategori', options: cats.map((c) => [c.id, c.name]), get: (r) => s(r.categoryId) }}
    fromRow={(r) => ({ code: s(r?.code), categoryId: s(r?.categoryId), name: s(r?.name), description: s(r?.description) })}
    toBody={(v, r) => (r ? { name: v.name, description: v.description || null } : { categoryId: v.categoryId, name: v.name, description: v.description || null })}
    importRow={(x) => { const c = cats.find((k) => k.name.toLowerCase() === (x.kategori ?? '').toLowerCase() || k.code === x.kategori); return !c ? 'Kategori tidak dikenal' : !x.nama ? 'Nama kosong' : { categoryId: c.id, name: x.nama, description: x.deskripsi || null }; }}
    sort={(a, b) => s(a.code).localeCompare(s(b.code))} />;
}
