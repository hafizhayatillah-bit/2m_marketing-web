'use client';
import { Crud, s } from '@/components/crud';
export default function Page() {
  return <Crud title="Kategori Barang" desc="Kategori utama barang. Sub kategori diatur di menu Sub Kategori Barang." list="/master/categories" create="/master/categories" update={(id) => `/master/categories/${id}`} del={(id) => `/master/categories/${id}/delete`}
    cols={[
      { h: 'Kode', v: (r) => s(r.code), text: (r) => s(r.code) },
      { h: 'Nama kategori', v: (r) => <b>{s(r.name)}</b>, text: (r) => s(r.name) },
      { h: 'Deskripsi', v: (r) => s(r.description), text: (r) => s(r.description) },
      { h: 'Sub kategori', num: true, v: (r) => <span className="pill" style={{ background: 'var(--brand-50)', color: 'var(--brand)' }}>{Number(r.subCount ?? 0)}</span>, text: (r) => s(r.subCount) },
    ]}
    fields={[{ k: 'code', l: 'Kode', auto: true }, { k: 'name', l: 'Nama kategori', req: true }, { k: 'description', l: 'Deskripsi', type: 'textarea' }]}
    fromRow={(r) => ({ code: s(r?.code), name: s(r?.name), description: s(r?.description) })}
    toBody={(v) => ({ name: v.name, description: v.description || null })}
    importRow={(x) => (x.nama ? { name: x.nama, description: x.deskripsi || null } : 'Nama kosong')}
    sort={(a, b) => s(a.code).localeCompare(s(b.code))} />;
}
