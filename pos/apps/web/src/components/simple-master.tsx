'use client';

/* Halaman CRUD sederhana gaya preview (headHTML + toolbar + tabel + drawer): dipakai Master Bank, Kategori Konsumen,
   Metode Pembayaran, Opsi Pengiriman, Kategori Pengeluaran, dan Supplier. */
import { useCallback, useEffect, useState } from 'react';
import { IconArchive, IconEdit } from './icons';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { FormDrawer, IconBtn, Msg, PageTitle, Pill, SearchBox, Table, type FormField } from './ui';

export interface Row { id: string; name: string; isActive: boolean; [k: string]: unknown }

export function SimpleMaster({ title, desc, list, create, update, fields, cols, toBody, fromRow, lock }: {
  title: string; desc: string; list: string; create: string; update: (id: string) => string;
  fields: FormField[]; cols: [string, (r: Row) => React.ReactNode, boolean?][];
  toBody: (v: Record<string, string>) => Record<string, unknown>; fromRow: (r?: Row) => Record<string, string>; lock?: (r: Row) => string | null;
}) {
  const { me } = useSession();
  const sa = me.role === 'SUPERADMIN';
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [st, setSt] = useState('semua');
  const [form, setForm] = useState<null | { r?: Row }>(null);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(async () => { try { setRows(await api<Row[]>(list)); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } }, [list]);
  useEffect(() => { void load(); }, [load]);
  const shown = rows.filter((r) => (st === 'semua' || (st === 'aktif') === r.isActive) && JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));
  const toggle = async (r: Row) => { try { await api(update(r.id), { method: 'PATCH', json: { isActive: !r.isActive } }); setMsg({ t: r.isActive ? 'Diarsipkan' : 'Diaktifkan', ok: true }); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  return (
    <>
      <PageTitle title={title} desc={desc} action={sa ? undefined : <span className="ro">Hanya lihat · Kepala Cabang</span>} />
      <Msg text={msg.t} ok={msg.ok} />
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder={`Cari ${title.replace('Master ', '').toLowerCase()}…`} />
        <label className="sr" htmlFor="fs">Status</label>
        <select className="sel" id="fs" value={st} onChange={(e) => setSt(e.target.value)}><option value="semua">Semua status</option><option value="aktif">Aktif</option><option value="arsip">Diarsipkan</option></select>
        <div style={{ flex: 1 }} />
        {sa && <button className="btn btn-blue" onClick={() => setForm({})}>+ Tambah</button>}
      </div>
      <Table head={[...cols.map((c) => c[0]), 'Status', '']} num={cols.map((c, i) => (c[2] ? i : -1)).filter((i) => i >= 0)} foot={<><span>{shown.length} dari {rows.length} data</span><span>Baris per halaman: 25</span></>}>
        {shown.map((r) => (
          <tr key={r.id}>
            {cols.map(([h, f, n]) => <td key={h} className={n ? 'num' : ''}>{f(r)}</td>)}
            <td><Pill tone={r.isActive ? 'on' : 'warn'}>{r.isActive ? 'Aktif' : 'Diarsipkan'}</Pill></td>
            <td className="act">
              {sa && <IconBtn label="Ubah" onClick={() => setForm({ r })}><IconEdit /></IconBtn>}
              {sa && !lock?.(r) && <IconBtn label={r.isActive ? 'Arsipkan' : 'Aktifkan'} danger={r.isActive} onClick={() => void toggle(r)}><IconArchive /></IconBtn>}
            </td>
          </tr>
        ))}
        {shown.length === 0 && <tr><td colSpan={cols.length + 2} className="muted" style={{ textAlign: 'center', padding: 40 }}>Tidak ada data yang cocok. Ubah pencarian atau filter.</td></tr>}
      </Table>
      {form && (
        <FormDrawer title={`${form.r ? 'Ubah' : 'Tambah'} ${title.replace('Master ', '').toLowerCase()}`} fields={fields} initial={fromRow(form.r)} onClose={() => setForm(null)}
          onSave={async (v) => { await api(form.r ? update(form.r.id) : create, { method: form.r ? 'PATCH' : 'POST', json: toBody(v) }); setMsg({ t: form.r ? 'Perubahan disimpan' : 'Data ditambahkan', ok: true }); await load(); }} />
      )}
    </>
  );
}

/** Master sederhana berbasis MasterItem (kind + nama + atribut extra). */
export function ItemMaster({ kind, title, desc, extra = [] }: { kind: string; title: string; desc: string; extra?: (FormField & { col?: string })[] }) {
  const ex = (r: Row) => (r.extra ?? {}) as Record<string, unknown>;
  return (
    <SimpleMaster title={title} desc={desc} list={`/master/items?kind=${kind}`} create="/master/items" update={(id) => `/master/items/${id}`}
      fields={[{ key: 'name', label: 'Nama', required: true }, ...extra]}
      cols={[['Nama', (r) => <b>{r.name}</b>], ...extra.filter((f) => f.col).map((f) => [f.col!, (r: Row) => String(ex(r)[f.key] ?? '-')] as [string, (r: Row) => React.ReactNode])]}
      fromRow={(r) => ({ name: r?.name ?? '', ...Object.fromEntries(extra.map((f) => [f.key, String((r ? ex(r)[f.key] : '') ?? '')])) })}
      toBody={(v) => ({ kind, name: v.name, extra: Object.fromEntries(extra.map((f) => [f.key, f.type === 'number' ? Number(v[f.key] || 0) : v[f.key] ?? ''])) })}
      lock={(r) => (ex(r).system ? 'system' : null)} />
  );
}
