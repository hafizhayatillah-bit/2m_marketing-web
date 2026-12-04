'use client';
import { useEffect, useState } from 'react';
import { Crud, s } from '@/components/crud';
import { api } from '@/lib/api';
const F = ['name', 'contact', 'phone', 'email', 'city', 'bankName', 'rekName', 'rekNo', 'address'] as const;
export default function Page() {
  const [banks, setBanks] = useState<string[]>([]);
  useEffect(() => { void api<{ name: string; isActive: boolean }[]>('/master/items?kind=BANK').then((r) => setBanks(r.filter((b) => b.isActive).map((b) => b.name))); }, []);
  return <Crud wide title="Master Supplier" desc="Termasuk cabang 2M sendiri untuk pembelian antar cabang. Nama dan telepon dicek supaya tidak dobel." list="/master/suppliers" create="/master/suppliers" update={(id) => `/master/suppliers/${id}`} del={(id) => `/master/suppliers/${id}/delete`}
    cols={[
      { h: 'Kode', v: (r) => s(r.code), text: (r) => s(r.code) },
      { h: 'Nama supplier', v: (r) => <b>{s(r.name)}</b>, text: (r) => s(r.name) },
      { h: 'Kontak person', v: (r) => s(r.contact), text: (r) => s(r.contact) },
      { h: 'Telepon', v: (r) => s(r.phone), text: (r) => s(r.phone) },
      { h: 'Kota', v: (r) => s(r.city), text: (r) => s(r.city) },
      { h: 'Bank', v: (r) => (r.bankName ? <>{s(r.bankName)}<br /><span className="muted" style={{ fontSize: 12 }}>{s(r.rekNo)}</span></> : <span className="muted">-</span>), text: (r) => [r.bankName, r.rekNo].filter(Boolean).join(' ') },
    ]}
    fields={[{ k: 'code', l: 'Kode', auto: true }, { k: 'name', l: 'Nama supplier', req: true }, { k: 'contact', l: 'Kontak person' }, { k: 'phone', l: 'Telepon', req: true, hint: 'Contoh +6281234567890' }, { k: 'email', l: 'Email' }, { k: 'city', l: 'Kota' },
      { k: 'bankName', l: 'Bank', type: 'select', options: [['', ''], ...banks.map((b) => [b, b] as [string, string])] }, { k: 'rekName', l: 'Nama rekening' }, { k: 'rekNo', l: 'Nomor rekening' }, { k: 'address', l: 'Alamat', type: 'textarea' }]}
    fromRow={(r) => Object.fromEntries([['code', s(r?.code)], ...F.map((k) => [k, s(r?.[k])])])}
    toBody={(v) => Object.fromEntries(F.map((k) => [k, k === 'name' ? v[k] : v[k] || null]))}
    importRow={(x) => (!x.nama ? 'Nama kosong' : { name: x.nama, contact: x['kontak person'] || x.kontak || null, phone: x.telepon || null, email: x.email || null, city: x.kota || null, address: x.alamat || null })}
    sort={(a, b) => s(a.code).localeCompare(s(b.code))} />;
}
