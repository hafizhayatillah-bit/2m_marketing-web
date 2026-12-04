'use client';
import { editAllowed, useMenuAccess } from '@/lib/menu-access';
import { usePathname } from 'next/navigation';
import { usePager } from './pager';

/* Halaman CRUD persis preview crudHTML: headHTML + toolbarHTML (cari, filter, status, Import/Export, + Tambah)
   + tabel (kolom, Status, aksi ikon Ubah/Hapus) + drawer form (kode otomatis, textarea, select, saklar). */
import { useCallback, useEffect, useState } from 'react';
import { Act, I } from './act';
import { api } from '@/lib/api';
import { exportCsv, pickCsv } from '@/lib/csv';
import { useSession } from '@/lib/session';
import { Drawer, Modal, Msg, SearchBox, Switch } from './ui';

export type Row = { id: string; isActive: boolean; [k: string]: unknown };
export interface Col { h: string; v: (r: Row) => React.ReactNode; text: (r: Row) => string; num?: boolean }
export interface Fld { k: string; l: string; type?: 'text' | 'textarea' | 'select' | 'number' | 'bool'; req?: boolean; hint?: string; auto?: boolean; options?: [string, string][]; lockEdit?: boolean }

export function Crud({ title, desc, list, create, update, del, cols, fields, fromRow, toBody, filter, importRow, lock, wide, autoLabel, sort }: {
  title: string; desc: string; list: string; create: string; update: (id: string) => string; del: (id: string) => string;
  cols: Col[]; fields: Fld[]; fromRow: (r?: Row) => Record<string, string>; toBody: (v: Record<string, string>, r?: Row) => Record<string, unknown>;
  filter?: { l: string; options: [string, string][]; get: (r: Row) => string }; importRow?: (r: Record<string, string>) => Record<string, unknown> | string;
  lock?: (r: Row) => boolean; wide?: boolean; autoLabel?: (v: Record<string, string>, r?: Row) => string; sort?: (a: Row, b: Row) => number;
}) {
  const { me } = useSession();
  // Superadmin, atau Kepala Cabang yang diberi izin Kelola di Akses Menu.
  const [macc] = useMenuAccess();
  const sa = editAllowed(me, macc, usePathname());
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState(''); const [fv, setFv] = useState(''); const [st, setSt] = useState('semua');
  const [form, setForm] = useState<null | { r?: Row; v: Record<string, string> }>(null);
  const [delRow, setDelRow] = useState<Row | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(async () => { try { setRows(await api<Row[]>(list)); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } }, [list]);
  useEffect(() => { void load(); }, [load]);
  const ql = q.toLowerCase();
  const shown = rows.filter((r) => (st === 'semua' || (st === 'aktif') === r.isActive) && (!fv || !filter || filter.get(r) === fv) && (!ql || cols.some((c) => c.text(r).toLowerCase().includes(ql)))).sort(sort ?? (() => 0));
  const save = async () => {
    if (!form) return; setErr('');
    for (const f of fields) if (f.req && !f.auto && f.type !== 'bool' && !(form.v[f.k] ?? '').trim()) return setErr(`${f.l} wajib diisi`);
    try {
      await api(form.r ? update(form.r.id) : create, { method: form.r ? 'PATCH' : 'POST', json: toBody(form.v, form.r) });
      setMsg({ t: form.r ? 'Perubahan disimpan' : 'Data ditambahkan', ok: true }); setForm(null); await load();
    } catch (e) { setErr((e as Error).message); }
  };
  const imp = async () => {
    const data = await pickCsv(); if (!data.length || !importRow) return;
    let ok = 0, up = 0; const bad: string[] = [];
    for (const [i, r] of data.entries()) {
      const b = importRow(r);
      if (typeof b === 'string') { bad.push(`baris ${i + 2}: ${b}`); continue; }
      // Nama sudah ada → perbarui data itu (file hasil Export bisa diubah lalu di-import ulang).
      const same = rows.find((x) => String(x.name ?? '').trim().toLowerCase() === String((b as { name?: unknown }).name ?? '').trim().toLowerCase());
      try {
        if (same) { await api(update(same.id), { method: 'PATCH', json: b }); up++; }
        else { await api(create, { method: 'POST', json: b }); ok++; }
      } catch (e) { bad.push(`baris ${i + 2}: ${(e as Error).message}`); }
    }
    setMsg({ t: `${ok} data ditambahkan, ${up} diperbarui${bad.length ? `. ${bad.length} dilewati — ${bad.slice(0, 3).join('; ')}` : ''}`, ok: !bad.length || ok + up > 0 }); await load();
  };
  const ro = !sa || (form?.r && lock?.(form.r));
  const set = (k: string, val: string) => form && setForm({ ...form, v: { ...form.v, [k]: val } });

  const pg = usePager(shown, 'data');
  return (
    <>
      <div className="row between"><div style={{ minWidth: 0 }}><h1 className="h1">{title}</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 680 }}>{desc}</p></div>
        <div className="row">{!sa && <span className="ro">Hanya lihat · Kepala Cabang</span>}</div></div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder={`Cari ${title.toLowerCase()}…`} />
        {filter && <><label className="sr" htmlFor="ff">{filter.l}</label><select className="sel" id="ff" value={fv} onChange={(e) => setFv(e.target.value)}><option value="">Semua {filter.l.toLowerCase()}</option>{filter.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></>}
        <label className="sr" htmlFor="fs">Status</label>
        <select className="sel" id="fs" value={st} onChange={(e) => setSt(e.target.value)}><option value="semua">Semua status</option><option value="aktif">Aktif</option><option value="arsip">Diarsipkan</option></select>
        <div style={{ flex: 1 }} />
        {sa && importRow && <button className="btn withic" title="File .xlsx atau .csv. Paling mudah: Export dulu, ubah/isi barisnya, lalu Import file itu." onClick={() => void imp()}><I n="upload" />Import Excel</button>}
        {sa && importRow && <button className="btn" title="Unduh file kosong dengan judul kolom yang benar" onClick={() => exportCsv(`template-${title.toLowerCase().replace(/\s+/g, '-')}`, cols.map((c) => c.h), [])}>Template</button>}
        <button className="btn withic" onClick={() => exportCsv(title.toLowerCase().replace(/\s+/g, '-'), [...cols.map((c) => c.h), 'Status'], shown.map((r) => [...cols.map((c) => c.text(r)), r.isActive ? 'Aktif' : 'Diarsipkan']))}><I n="download" />Export Excel</button>
        {sa && <button className="btn btn-blue withic" onClick={() => { setErr(''); setForm({ v: fromRow() }); }}><I n="plus" />Tambah</button>}
      </div>
      <div className="panel" style={{ padding: 0 }}>
        <div className="scroll"><table className="tbl">
          <thead><tr>{cols.map((c) => <th key={c.h} className={c.num ? 'num' : ''}>{c.h}</th>)}<th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((r) => (
              <tr key={r.id}>
                {cols.map((c) => <td key={c.h} className={c.num ? 'num' : ''}>{c.v(r)}</td>)}
                <td><span className={`pill ${r.isActive ? 'st-on' : 'st-arc'}`}>{r.isActive ? 'Aktif' : 'Diarsipkan'}</span></td>
                <td className="act">
                  <Act label={sa ? 'Ubah' : 'Lihat'} onClick={() => { setErr(''); setForm({ r, v: fromRow(r) }); }} />
                  {sa && !lock?.(r) && (r.isActive ? <Act label="Hapus" onClick={() => setDelRow(r)} /> : <Act label="Aktifkan" onClick={() => void api(update(r.id), { method: 'PATCH', json: { isActive: true } }).then(() => { setMsg({ t: 'Diaktifkan lagi', ok: true }); return load(); }).catch((e: Error) => setMsg({ t: e.message, ok: false }))} />)}
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={cols.length + 2} style={{ textAlign: 'center', padding: 40 }} className="muted">Tidak ada data yang cocok. Ubah pencarian atau filter.</td></tr>}
          </tbody>
        </table></div>{pg.bar}
      </div>

      {form && (
        <Drawer wide={wide} title={`${form.r ? (sa ? 'Ubah' : 'Lihat') : 'Tambah'} ${title.replace('Master ', '').toLowerCase()}`} onClose={() => setForm(null)}
          footer={<><span style={{ marginRight: 'auto' }} /><button className="btn" onClick={() => setForm(null)}>{ro ? 'Tutup' : 'Batal'}</button>{!ro && <button className="btn btn-blue" onClick={save}>Simpan</button>}</>}>
          {form.r && lock?.(form.r) && <p className="warnbox" style={{ margin: 0 }}>Data sistem, tidak bisa diubah atau dihapus.</p>}
          <div className="grid2">
            {fields.map((f) => {
              const id = `fd-${f.k}`, val = form.v[f.k] ?? '', dis = !!ro || (f.lockEdit && !!form.r);
              if (f.auto) return <div className="fld" key={f.k}><label className="lbl" htmlFor={id}>{f.l}</label><input className="inp" id={id} readOnly value={form.r ? val : autoLabel?.(form.v, form.r) ?? 'Otomatis'} /><span className="hint">Dibuat otomatis oleh sistem</span></div>;
              if (f.type === 'bool') return <div className="fld" key={f.k}><Switch checked={val === '1'} disabled={dis} onChange={(b) => set(f.k, b ? '1' : '0')} label={f.l} />{f.hint && <span className="hint">{f.hint}</span>}</div>;
              return (
                <div className="fld" key={f.k} style={f.type === 'textarea' ? { gridColumn: '1/-1' } : undefined}>
                  <label className="lbl" htmlFor={id}>{f.l}{f.req ? ' *' : ''}</label>
                  {f.type === 'textarea' ? <textarea className="inp" id={id} disabled={dis} value={val} onChange={(e) => set(f.k, e.target.value)} />
                    : f.type === 'select' ? <select className="inp" id={id} disabled={dis} value={val} onChange={(e) => set(f.k, e.target.value)}>{f.options?.map(([v, l]) => <option key={v} value={v}>{l || 'Pilih…'}</option>)}</select>
                    : <input className="inp" id={id} disabled={dis} inputMode={f.type === 'number' ? 'numeric' : undefined} value={val} onChange={(e) => set(f.k, f.type === 'number' ? e.target.value.replace(/[^\d]/g, '') : e.target.value)} />}
                  {f.hint && <span className="hint">{f.hint}</span>}
                </div>
              );
            })}
          </div>
          {err && <p role="alert" className="alert">{err}</p>}
        </Drawer>
      )}
      {delRow && (
        <Modal title={`Hapus ${String(delRow.name ?? '')}?`} width={460} onClose={() => setDelRow(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setDelRow(null)}>Batal</button><button className="btn btn-danger" onClick={() => { const r = delRow; setDelRow(null); void api<{ archived?: boolean }>(del(r.id), { method: 'POST' }).then((x) => { setMsg({ t: x.archived ? 'Sudah dipakai di data lain, jadi diarsipkan (tidak muncul di pilihan, riwayat tetap ada)' : 'Data dihapus', ok: true }); return load(); }).catch((e: Error) => setMsg({ t: e.message, ok: false })); }}>Hapus</button></>}>
          <p className="muted" style={{ margin: 0 }}>Data yang belum dipakai dihapus permanen. Yang sudah dipakai diarsipkan supaya riwayat tetap utuh.</p>
        </Modal>
      )}
    </>
  );
}

/** Master sederhana berbasis MasterItem (kind + nama + atribut di `extra`). */
/** Sama dengan normalisasi judul kolom saat import (lib/csv). */
const nk = (h: string) => h.toLowerCase().replace(/\(.*?\)/g, '').replace(/[*:]/g, '').replace(/\s+/g, ' ').trim();
export const ex = (r?: Row) => ((r?.extra ?? {}) as Record<string, unknown>);
export const s = (v: unknown) => (v == null ? '' : String(v));

export type XFld = Fld & { col?: string; render?: (r: Row) => React.ReactNode; num?: boolean };
/** Crud untuk MasterItem: kolom/field selain nama disimpan di `extra`. */
export function ItemCrud({ kind, title, desc, nameLabel = 'Nama', extra, before = [], filter, sort, importRow, extraCols = [] }: {
  kind: string; title: string; desc: string; nameLabel?: string; extra: XFld[]; before?: XFld[]; filter?: { l: string; options: [string, string][]; key: string };
  sort?: (a: Row, b: Row) => number; importRow?: (r: Record<string, string>) => Record<string, unknown> | string; extraCols?: Col[];
}) {
  const all = [...before, { k: 'name', l: nameLabel, req: true } as XFld, ...extra];
  const colOf = (f: XFld): Col => f.k === 'name'
    ? { h: nameLabel, v: (r) => <b>{r.name as string}{ex(r).system ? <> <span className="pill st-arc">Sistem</span></> : null}</b>, text: (r) => s(r.name) }
    : { h: f.col!, num: f.num, v: f.render ?? ((r) => s(ex(r)[f.k]) || <span className="muted">-</span>), text: (r) => (f.type === 'bool' ? (ex(r)[f.k] ? 'Ya' : 'Tidak') : s(ex(r)[f.k])) };
  const keys = [...before, ...extra];
  const body = (v: Record<string, string>) => ({ kind, name: v.name, extra: Object.fromEntries(keys.map((f) => [f.k, f.type === 'number' ? Number(v[f.k] || 0) : f.type === 'bool' ? v[f.k] === '1' : v[f.k] ?? ''])) });
  return (
    <Crud title={title} desc={desc} list={`/master/items?kind=${kind}`} create="/master/items" update={(id) => `/master/items/${id}`} del={(id) => `/master/items/${id}/delete`}
      cols={[...all.filter((f) => f.k === 'name' || f.col).map(colOf), ...extraCols]} fields={all} sort={sort}
      filter={filter && { l: filter.l, options: filter.options, get: (r) => s(ex(r)[filter.key]) }}
      fromRow={(r) => ({ name: s(r?.name), ...Object.fromEntries(keys.map((f) => [f.k, f.type === 'bool' ? (ex(r)[f.k] ? '1' : '0') : s(ex(r)[f.k] ?? (r ? '' : f.options?.[0]?.[0] ?? ''))])) })}
      toBody={(v, r) => { const b = body(v); return r ? { name: b.name, extra: { ...ex(r), ...b.extra } } : b; }}
      importRow={importRow ? (x) => { const b = importRow(x); return typeof b === 'string' ? b : { kind, ...b }; } : (x) => (x.nama ? body({ name: x.nama, ...Object.fromEntries(keys.map((f) => { const raw = x[nk(f.col ?? '')] ?? x[nk(f.l)] ?? x[f.k.toLowerCase()] ?? ''; return [f.k, f.type === 'bool' ? (/^(ya|yes|true|1|aktif)$/i.test(raw) ? '1' : '0') : f.type === 'number' ? raw.replace(/[^\d]/g, '') : raw]; })) }) : 'Nama kosong')}
      lock={(r) => !!ex(r).system} />
  );
}
