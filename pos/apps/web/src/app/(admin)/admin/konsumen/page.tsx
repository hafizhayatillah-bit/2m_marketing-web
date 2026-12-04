'use client';
import { usePager } from '@/components/pager';

/* Data Konsumen — persis preview konsumenHTML + custDrawer. */
import { useCallback, useEffect, useState } from 'react';
import { Act, I } from '@/components/act';
import { api } from '@/lib/api';
import { rp, dateID } from '@/lib/fmt';
import { ImportExport } from '@/components/import-export';
import { Drawer, Modal, Msg, SearchBox } from '@/components/ui';

interface C { id: string; name: string; phone: string | null; category: string; address: string | null; creditLimit: number; dueDays: number; isActive: boolean }
interface St { piutang: number; overdue: boolean; trx: number; spent: number }
interface Det extends C { receivables: { ref: string; invoiceNo: string; dueDate: string; outstanding: number }[]; sales: { id: string; invoiceNo: string; total: number; createdAt: string }[] }
const CAT: Record<string, string> = { KONSUMEN: 'Retail', WARUNG: 'Warung / Agen', REKAN: 'Rekan' };
type F = { name: string; category: string; phone: string; address: string; creditLimit: string; dueDays: string; status: string };
const wa = (c: { name: string; phone: string | null }, rows: Det['receivables']) => {
  const tot = rows.reduce((a, r) => a + r.outstanding, 0);
  const t = `Halo ${c.name}, kami dari 2M Sembako mengingatkan tagihan Anda sebesar ${rp(tot)}:\n${rows.map((r) => `- ${r.invoiceNo} ${rp(r.outstanding)} (jatuh tempo ${dateID(r.dueDate)})`).join('\n')}\nTerima kasih.`;
  window.open(`https://wa.me/${(c.phone ?? '').replace(/^0/, '62')}?text=${encodeURIComponent(t)}`, '_blank');
};

export default function KonsumenPage() {
  const [rows, setRows] = useState<C[]>([]);
  const [st, setSt] = useState<Record<string, St>>({});
  const [q, setQ] = useState(''); const [fk, setFk] = useState(''); const [fs, setFs] = useState('');
  const [form, setForm] = useState<null | { c?: C; f: F }>(null);
  const [det, setDet] = useState<Det | null>(null);
  const [del, setDel] = useState<C | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(async () => { const [c, s] = await Promise.all([api<C[]>('/finance/customers'), api<Record<string, St>>('/finance/customers-stats')]); setRows(c); setSt(s); }, []);
  useEffect(() => { void load(); }, [load]);
  const s0: St = { piutang: 0, overdue: false, trx: 0, spent: 0 };
  const S = (c: C) => st[c.id] ?? s0;
  const shown = rows.filter((c) => (!fk || c.category === fk) && (!fs || (fs === 'aktif') === c.isActive) && `${c.name} ${c.phone ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const tot = rows.reduce((a, c) => a + S(c).piutang, 0);
  const save = async () => {
    if (!form) return; const f = form.f; setErr('');
    if (!f.name.trim()) return setErr('Nama konsumen wajib diisi');
    const body = { name: f.name, category: f.category, phone: f.phone.replace(/\D/g, '') || undefined, address: f.address || null, creditLimit: Number(f.creditLimit || 0), dueDays: Number(f.dueDays || 0), ...(form.c ? { isActive: f.status === 'aktif' } : {}) };
    try { await api(form.c ? `/finance/customers/${form.c.id}` : '/finance/customers', { method: form.c ? 'PATCH' : 'POST', json: body }); setForm(null); setMsg({ t: form.c ? 'Konsumen diperbarui' : 'Konsumen ditambahkan', ok: true }); await load(); } catch (e) { setErr((e as Error).message); }
  };
  const open = (c?: C) => { setErr(''); setForm({ c, f: { name: c?.name ?? '', category: c?.category ?? 'KONSUMEN', phone: c?.phone ?? '', address: c?.address ?? '', creditLimit: c?.creditLimit ? String(c.creditLimit) : '', dueDays: String(c?.dueDays || 14), status: c && !c.isActive ? 'arsip' : 'aktif' } }); };
  const set = (p: Partial<F>) => form && setForm({ ...form, f: { ...form.f, ...p } });
  const fld = (k: keyof F, l: string, hint?: string, num?: boolean) => <div className="fld"><label className="lbl" htmlFor={`k-${k}`}>{l}</label><input className="inp" id={`k-${k}`} inputMode={num ? 'numeric' : undefined} value={form?.f[k] ?? ''} onChange={(e) => set({ [k]: num ? e.target.value.replace(/\D/g, '') : e.target.value })} />{hint && <span className="hint">{hint}</span>}</div>;

  const pg = usePager(shown, 'konsumen');
  return (
    <>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div><h1 className="h1">Data Konsumen</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 760 }}>Pelanggan terdaftar. Kategori menentukan harga (Retail atau Warung/Agen), limit kredit membatasi piutang di kasir.</p></div>
        <button className="btn btn-blue withic" onClick={() => open()}><I n="plus" />Tambah konsumen</button>
      </div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="cards5">
        <div className="mcard"><span>Total konsumen</span><b>{rows.length}</b><span>{rows.filter((c) => c.isActive).length} aktif</span></div>
        <div className="mcard"><span>Warung / Agen</span><b>{rows.filter((c) => c.category === 'WARUNG').length}</b><span>harga spesial</span></div>
        <div className="mcard"><span>Total piutang</span><b>{rp(tot)}</b><span>{rows.filter((c) => S(c).piutang > 0).length} berpiutang</span></div>
        <div className="mcard"><span>Limit hampir habis</span><b>{rows.filter((c) => c.creditLimit && S(c).piutang / c.creditLimit >= 0.8).length}</b><span>terpakai 80% atau lebih</span></div>
      </div>
      <div className="toolbar">
        <label className="sr" htmlFor="kk">Kategori</label>
        <select className="sel" id="kk" value={fk} onChange={(e) => setFk(e.target.value)}><option value="">Semua kategori</option>{Object.entries(CAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="sr" htmlFor="ks">Status</label>
        <select className="sel" id="ks" value={fs} onChange={(e) => setFs(e.target.value)}><option value="">Semua status</option><option value="aktif">Aktif</option><option value="arsip">Diarsipkan</option></select>
        <SearchBox value={q} onChange={setQ} placeholder="Cari nama atau telepon" />
        <div style={{ flex: 1 }} />
        <ImportExport kind="customers" onDone={() => void load()} />
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 900 }}>
        <thead><tr><th>Konsumen</th><th>Kategori</th><th>Telepon</th><th className="num">Limit kredit</th><th className="num">Piutang</th><th className="num">Transaksi</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
        <tbody>
          {pg.rows.map((c) => { const s = S(c), pct = c.creditLimit ? Math.min(100, Math.round((s.piutang / c.creditLimit) * 100)) : 0; return (
            <tr key={c.id}>
              <td><b>{c.name}</b><br /><span className="hint">{c.address || '-'}</span></td><td>{CAT[c.category]}</td><td>{c.phone || '-'}</td>
              <td className="num">{c.creditLimit ? rp(c.creditLimit) : 'Tanpa limit'}</td>
              <td className="num">{rp(s.piutang)}{c.creditLimit > 0 && s.piutang > 0 && <><br /><span className={`hint ${pct >= 80 ? 'minus' : ''}`}>{pct}% limit</span></>}{s.overdue && <><br /><span className="flag up">ada lewat tempo</span></>}</td>
              <td className="num">{s.trx}</td>
              <td><span className={`pill ${c.isActive ? 'st-on' : 'st-arc'}`}>{c.isActive ? 'Aktif' : 'Diarsipkan'}</span></td>
              <td className="act">
                <Act label="Lihat" onClick={() => void api<Det>(`/finance/customers/${c.id}/detail`).then(setDet).catch((e: Error) => setMsg({ t: e.message, ok: false }))} />
                <Act label="Ubah" onClick={() => open(c)} />
                {c.isActive && <Act label="Hapus" onClick={() => setDel(c)} />}
              </td>
            </tr>); })}
          {shown.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 36 }}>Belum ada konsumen.</td></tr>}
        </tbody></table></div>{pg.bar}
      </div>

      {det && (() => { const s = st[det.id] ?? s0; return (
        <Drawer title={det.name} onClose={() => setDet(null)} footer={<>{s.piutang > 0 && <button className="btn withic" onClick={() => wa(det, det.receivables)}><I n="send" />Tagih via WhatsApp</button>}<button className="btn" onClick={() => setDet(null)} style={{ marginLeft: 'auto' }}>Tutup</button></>}>
          <div className="kv">
            <div><span>Kategori harga</span>{CAT[det.category]}</div><div><span>Telepon</span>{det.phone || '-'}</div>
            <div><span>Limit kredit</span>{det.creditLimit ? rp(det.creditLimit) : 'Tanpa limit'}</div><div><span>Sisa limit</span>{det.creditLimit ? rp(Math.max(0, det.creditLimit - s.piutang)) : '-'}</div>
            <div><span>Tempo standar</span>{det.dueDays || 14} hari</div><div><span>Total belanja</span>{rp(s.spent)}</div>
          </div>
          {det.address && <div className="preview-box"><b>Alamat</b>{det.address}</div>}
          {s.overdue && <div className="warnbox" style={{ background: 'var(--accent-50)', color: 'var(--accent)' }}>Ada tagihan lewat jatuh tempo. Piutang baru di kasir diblokir sampai dibayar.</div>}
          <h3 className="h3s">Piutang berjalan · {rp(s.piutang)}</h3>
          {det.receivables.length ? det.receivables.map((p) => <div key={p.ref} className="row between" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}><span>{p.invoiceNo} <span className="hint">jatuh tempo {dateID(p.dueDate)}</span></span><b>{rp(p.outstanding)}</b></div>) : <span className="muted">Tidak ada.</span>}
          <h3 className="h3s">Transaksi terakhir</h3>
          {det.sales.length ? det.sales.map((t) => <div key={t.id} className="row between" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}><span>{t.invoiceNo} <span className="hint">{dateID(t.createdAt)}</span></span><b>{rp(t.total)}</b></div>) : <span className="muted">Belum ada.</span>}
        </Drawer>); })()}

      {form && (
        <Drawer title={form.c ? 'Ubah konsumen' : 'Tambah konsumen'} onClose={() => setForm(null)} footer={<><span style={{ marginRight: 'auto' }} /><button className="btn" onClick={() => setForm(null)}>Batal</button><button className="btn btn-blue" onClick={save}>Simpan</button></>}>
          <div className="grid2">
            {fld('name', 'Nama konsumen *')}
            <div className="fld"><label className="lbl" htmlFor="k-cat">Kategori konsumen</label><select className="inp" id="k-cat" value={form.f.category} onChange={(e) => set({ category: e.target.value })}>{Object.entries(CAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            {fld('phone', 'Telepon / WhatsApp', 'Dipakai untuk login member toko online dan tagihan.', true)}
            {fld('creditLimit', 'Limit kredit (Rp)', 'Kosongkan kalau tidak boleh berutang.', true)}
            {fld('dueDays', 'Tempo standar (hari)', undefined, true)}
            {form.c && <div className="fld"><label className="lbl" htmlFor="k-st">Status</label><select className="inp" id="k-st" value={form.f.status} onChange={(e) => set({ status: e.target.value })}><option value="aktif">Aktif</option><option value="arsip">Diarsipkan</option></select></div>}
            <div className="fld" style={{ gridColumn: '1/-1' }}><label className="lbl" htmlFor="k-addr">Alamat</label><textarea className="inp" id="k-addr" value={form.f.address} onChange={(e) => set({ address: e.target.value })} /></div>
          </div>
          {err && <p role="alert" className="alert">{err}</p>}
        </Drawer>
      )}
      {del && (
        <Modal title={`Hapus ${del.name}?`} width={460} onClose={() => setDel(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setDel(null)}>Batal</button><button className="btn btn-danger" onClick={() => { const d = del; setDel(null); void api<{ archived?: boolean }>(`/finance/customers/${d.id}/delete`, { method: 'POST' }).then((r) => { setMsg({ t: r.archived ? 'Konsumen sudah punya transaksi atau piutang, jadi diarsipkan' : 'Konsumen dihapus', ok: true }); return load(); }).catch((e: Error) => setMsg({ t: e.message, ok: false })); }}>Hapus</button></>}>
          <p className="muted" style={{ margin: 0 }}>Konsumen yang sudah punya transaksi atau piutang diarsipkan (tidak muncul di kasir, riwayat tetap ada). Yang belum pernah bertransaksi dihapus permanen.</p>
        </Modal>
      )}
    </>
  );
}
