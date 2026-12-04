'use client';
import { Crud, s } from '@/components/crud';
export default function Page() {
  return <Crud title="Master Satuan" desc="Satuan dipakai di multi satuan produk (pcs, pak, dus, karung)." list="/master/units" create="/master/units" update={(id) => `/master/units/${id}`} del={(id) => `/master/units/${id}/delete`}
    cols={[{ h: 'Kode', v: (r) => s(r.code), text: (r) => s(r.code) }, { h: 'Nama satuan', v: (r) => s(r.name), text: (r) => s(r.name) }, { h: 'Deskripsi', v: (r) => s(r.description), text: (r) => s(r.description) }]}
    fields={[{ k: 'code', l: 'Kode', req: true, lockEdit: true, hint: '3 huruf/angka, dipakai di kode produk otomatis (contoh PCS, DUS, KRG)' }, { k: 'name', l: 'Nama satuan', req: true }, { k: 'description', l: 'Deskripsi', type: 'textarea' }]}
    fromRow={(r) => ({ code: s(r?.code), name: s(r?.name), description: s(r?.description) })}
    toBody={(v, r) => (r ? { name: v.name, description: v.description || null } : { code: v.code.toUpperCase(), name: v.name, description: v.description || null })}
    importRow={(x) => (!x.nama ? 'Nama kosong' : !/^[A-Za-z0-9]{3}$/.test(x.kode ?? '') ? 'Kode 3 karakter' : { code: x.kode.toUpperCase(), name: x.nama, description: x.deskripsi || null })}
    sort={(a, b) => s(a.name).localeCompare(s(b.name))} />;
}
