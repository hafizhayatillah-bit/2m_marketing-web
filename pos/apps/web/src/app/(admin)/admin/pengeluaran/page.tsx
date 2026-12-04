'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

/* Data Pengeluaran — persis preview pengeluaranHTML: kartu, periode, filter, "Per kategori", tabel + total. */
import { useCallback, useEffect, useState } from 'react';
import { Act, I } from '@/components/act';
import { api } from '@/lib/api';
import { exportCsv, isoDate, pickCsv } from '@/lib/csv';
import { dateID, rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';
import { Drawer, Modal, Msg, SearchBox } from '@/components/ui';

interface Exp { id: string; date: string; branchId: string; category: string; note: string; amount: number; source: string; manual: boolean; hasReceipt?: boolean }
const STL = 'Stok Tidak Layak Jual';
const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = () => iso(new Date());
const addDays = (s: string, n: number) => { const d = new Date(s); d.setDate(d.getDate() + n); return iso(d); };
type F = { date: string; branchId: string; category: string; amount: string; note: string; fund: string; receipt?: string | null; rname?: string };
/** Foto nota dikompres (sisi terpanjang 1600 px, JPEG 0.8); PDF dikirim apa adanya (maks 3 MB). */
const readReceipt = (f: File): Promise<string> => new Promise((res, rej) => {
  if (f.type === 'application/pdf') { if (f.size > 3_000_000) return rej(new Error('PDF maksimal 3 MB')); const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Gagal membaca file')); r.readAsDataURL(f); return; }
  if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return rej(new Error('Bukti harus foto (JPG/PNG/WebP) atau PDF'));
  const img = new Image(); const url = URL.createObjectURL(f);
  img.onload = () => { const k = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.8)); };
  img.onerror = () => rej(new Error('Foto tidak bisa dibaca')); img.src = url;
});
const receiptUrl = (id: string) => `/api/finance/expenses/${id}/receipt`;

export default function PengeluaranPage() {
  const { me } = useSession();
  const short = (id: string) => (me.branches.find((b) => b.id === id)?.name ?? '-').replace('2M Sembako - ', '');
  const [per, setPer] = useState('bulan'); const [d1, setD1] = useState(today()); const [d2, setD2] = useState(today());
  const [cab, setCab] = useCab(); const [kat, setKat] = useState(''); const [q, setQ] = useState('');
  const [rows, setRows] = useState<Exp[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [form, setForm] = useState<null | { e?: Exp; f: F }>(null);
  const [del, setDel] = useState<Exp | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const t = today();
  const [a, b] = per === 'hari' ? [t, t] : per === 'kemarin' ? [addDays(t, -1), addDays(t, -1)] : per === '7' ? [addDays(t, -6), t] : per === 'bulan' ? [t.slice(0, 8) + '01', t] : per === 'semua' ? ['2000-01-01', '2999-12-31'] : [d1, d2];
  const load = useCallback(async () => setRows(await api<Exp[]>(`/finance/expenses-all?from=${a}T00:00:00&to=${b}T23:59:59${cab ? `&branchId=${cab}` : ''}`)), [a, b, cab]);
  useEffect(() => { void load().catch((e: Error) => setMsg({ t: e.message, ok: false })); }, [load]);
  useEffect(() => { void api<{ name: string; isActive: boolean }[]>('/master/items?kind=KATEGORI_PENGELUARAN').then((r) => setCats(r.filter((c) => c.isActive && c.name !== STL).map((c) => c.name))); }, []);
  const shown = rows.filter((e) => (!kat || e.category === kat) && `${e.note} ${e.category}`.toLowerCase().includes(q.toLowerCase()));
  const tot = shown.reduce((s, e) => s + e.amount, 0);
  const byK: Record<string, number> = {}; shown.forEach((e) => { byK[e.category] = (byK[e.category] ?? 0) + e.amount; });
  const ks = Object.entries(byK).sort((x, y) => y[1] - x[1]); const max = ks[0]?.[1] ?? 1;
  const open = (e?: Exp) => { setErr(''); setForm({ e, f: { date: e ? iso(new Date(e.date)) : t, branchId: e?.branchId ?? me.homeBranchId ?? me.branches[0]?.id ?? '', category: e?.category ?? cats[0] ?? '', amount: e ? String(e.amount) : '', note: e?.note ?? '', fund: e?.source === 'Rekening bank' ? 'bank' : 'kas' } }); };
  const set = (p: Partial<F>) => form && setForm({ ...form, f: { ...form.f, ...p } });
  const save = async () => {
    if (!form) return; const f = form.f; setErr('');
    if (f.date > t) return setErr('Tanggal tidak boleh di masa depan');
    if (!Number(f.amount)) return setErr('Nilai harus lebih dari 0');
    if (!f.note.trim()) return setErr('Keterangan wajib diisi');
    const body = { branchId: f.branchId, category: f.category, amount: Number(f.amount), date: `${f.date}T12:00:00`, note: f.note, fund: f.fund, ...(f.receipt !== undefined ? { receipt: f.receipt } : {}) };
    try { await api(form.e ? `/finance/expenses/${form.e.id}` : '/finance/expenses', { method: form.e ? 'PATCH' : 'POST', json: body }); setForm(null); setMsg({ t: form.e ? 'Pengeluaran diperbarui' : `Pengeluaran ${rp(body.amount)} dicatat`, ok: true }); await load(); } catch (e) { setErr((e as Error).message); }
  };
  const imp = async () => {
    const data = await pickCsv(); if (!data.length) return; let ok = 0, bad = 0;
    for (const r0 of data) {
      const r: Record<string, string> = { ...r0, tanggal: isoDate(r0.tanggal) || r0.tanggal || '' };
      const br = me.branches.find((x) => x.name.replace('2M Sembako - ', '').toLowerCase() === (r.cabang ?? '').toLowerCase() || x.code === r.cabang);
      const n = Number((r.nilai ?? '').replace(/\D/g, ''));
      if (!br || !cats.includes(r.kategori) || !n || !/^\d{4}-\d{2}-\d{2}$/.test(r.tanggal ?? '')) { bad++; continue; }
      try { await api('/finance/expenses', { method: 'POST', json: { branchId: br.id, category: r.kategori, amount: n, date: `${r.tanggal}T12:00:00`, note: r.keterangan || '-' } }); ok++; } catch { bad++; }
    }
    setMsg({ t: `${ok} pengeluaran ditambahkan${bad ? `, ${bad} baris dilewati (cek tanggal YYYY-MM-DD, cabang, kategori, nilai)` : ''}`, ok: true }); await load();
  };

  const pg = usePager(shown, 'pengeluaran');
  return (
    <>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div><h1 className="h1">Data Pengeluaran</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 760 }}>Pengeluaran operasional yang dicatat manual, ditambah yang otomatis: stok rusak/kedaluwarsa/hilang dan kas keluar dari laci kasir. Yang otomatis tidak diubah di sini supaya angka kas dan stok tetap cocok.</p></div>
        <button className="btn btn-blue withic" onClick={() => open()}><I n="plus" />Catat pengeluaran</button>
      </div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="cards5">
        <div className="mcard"><span>Total pengeluaran</span><b>{rp(tot)}</b><span>{shown.length} catatan</span></div>
        <div className="mcard"><span>Operasional manual</span><b>{rp(shown.filter((e) => e.manual).reduce((s, e) => s + e.amount, 0))}</b><span>dicatat petugas</span></div>
        <div className="mcard"><span>Stok tidak layak jual</span><b>{rp(shown.filter((e) => e.category === STL).reduce((s, e) => s + e.amount, 0))}</b><span>otomatis dari stok</span></div>
        <div className="mcard"><span>Kategori terbesar</span><b style={{ fontSize: 16 }}>{ks[0]?.[0] ?? '-'}</b><span>{ks[0] ? rp(ks[0][1]) : ''}</span></div>
      </div>
      <div className="toolbar">
        <div className="segs" role="group" aria-label="Periode">{[['hari', 'Hari ini'], ['kemarin', 'Kemarin'], ['7', '7 hari'], ['bulan', 'Bulan ini'], ['semua', 'Semua'], ['custom', 'Pilih tanggal']].map(([k, l]) => <button key={k} aria-pressed={per === k} onClick={() => setPer(k)}>{l}</button>)}</div>
        {per === 'custom' && <><label className="sr" htmlFor="ed1">Dari</label><input className="sel" type="date" id="ed1" value={d1} onChange={(e) => setD1(e.target.value)} /><label className="sr" htmlFor="ed2">Sampai</label><input className="sel" type="date" id="ed2" value={d2} onChange={(e) => setD2(e.target.value)} /></>}
        {me.branches.length > 1 && <><label className="sr" htmlFor="ecab">Cabang</label><select className="sel" id="ecab" value={cab} onChange={(e) => setCab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((x) => <option key={x.id} value={x.id}>{x.name.replace('2M Sembako - ', '')}</option>)}</select></>}
        <label className="sr" htmlFor="ekat">Kategori</label>
        <select className="sel" id="ekat" value={kat} onChange={(e) => setKat(e.target.value)}><option value="">Semua kategori</option>{[...cats, STL, 'Kas keluar kasir'].map((k) => <option key={k}>{k}</option>)}</select>
        <SearchBox value={q} onChange={setQ} placeholder="Cari keterangan" />
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => void imp()}><I n="upload" />Import</button>
        <button className="btn withic" onClick={() => exportCsv('data-pengeluaran', ['Tanggal', 'Cabang', 'Kategori', 'Keterangan', 'Sumber dana', 'Nilai'], shown.map((e) => [iso(new Date(e.date)), short(e.branchId), e.category, e.note, e.source, e.amount]))}><I n="download" />Export Excel</button>
      </div>
      {ks.length > 0 && <section className="panel"><h2 className="h3s">Per kategori</h2><div className="hbars">{ks.map(([k, v]) => <div className="hb" key={k}><span>{k}</span><i style={{ width: `${Math.max(3, (v / max) * 100)}%` }} /><b>{rp(v)}</b></div>)}</div></section>}
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 860 }}>
        <thead><tr><th>Tanggal</th><th>Cabang</th><th>Kategori</th><th>Keterangan</th><th>Sumber dana</th><th>Bukti</th><th className="num">Nilai</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
        <tbody>
          {pg.rows.map((e) => (
            <tr key={e.id}>
              <td className="nw">{dateID(e.date)}</td><td>{short(e.branchId)}</td>
              <td>{e.category}{!e.manual && <> <span className="pill st-arc">Otomatis</span></>}</td><td>{e.note}</td><td>{e.source}</td>
              <td>{e.hasReceipt ? <a className="ibtn" href={receiptUrl(e.id)} target="_blank" rel="noreferrer" title="Lihat bukti bayar" aria-label="Lihat bukti bayar"><I n="receipt" /></a> : e.manual ? <span className="hint">Belum ada</span> : <span className="muted">-</span>}</td>
              <td className="num"><b>{rp(e.amount)}</b></td>
              <td className="act">{e.manual && <><Act label="Ubah" onClick={() => open(e)} /><Act label="Hapus" onClick={() => setDel(e)} /></>}</td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 36 }}>Tidak ada pengeluaran di periode ini.</td></tr>}
        </tbody>
        {shown.length > 0 && <tfoot><tr><td colSpan={6}><b>Total</b></td><td className="num"><b>{rp(tot)}</b></td><td /></tr></tfoot>}
      </table></div>{pg.bar}</div>

      {form && (
        <Drawer title={form.e ? 'Ubah pengeluaran' : 'Catat pengeluaran'} onClose={() => setForm(null)} footer={<><span style={{ marginRight: 'auto' }} /><button className="btn" onClick={() => setForm(null)}>Batal</button><button className="btn btn-blue" onClick={save}>Simpan</button></>}>
          <div className="grid2">
            <div className="fld"><label className="lbl" htmlFor="x-d">Tanggal *</label><input className="inp" type="date" id="x-d" max={t} value={form.f.date} onChange={(e) => set({ date: e.target.value })} /></div>
            <div className="fld"><label className="lbl" htmlFor="x-c">Cabang</label><select className="inp" id="x-c" value={form.f.branchId} onChange={(e) => set({ branchId: e.target.value })}>{me.branches.map((x) => <option key={x.id} value={x.id}>{x.name.replace('2M Sembako - ', '')}</option>)}</select></div>
            <div className="fld"><label className="lbl" htmlFor="x-k">Kategori</label><select className="inp" id="x-k" value={form.f.category} onChange={(e) => set({ category: e.target.value })}>{cats.map((k) => <option key={k}>{k}</option>)}</select></div>
            <div className="fld"><label className="lbl" htmlFor="x-n">Nilai (Rp) *</label><input className="inp" id="x-n" inputMode="numeric" value={form.f.amount} onChange={(e) => set({ amount: e.target.value.replace(/\D/g, '') })} /></div>
            <div className="fld"><label className="lbl" htmlFor="x-t">Keterangan *</label><input className="inp" id="x-t" value={form.f.note} onChange={(e) => set({ note: e.target.value })} /></div>
            <div className="fld" style={{ gridColumn: '1/-1' }}><span className="lbl">Bukti bayar / nota</span>
              {(() => { const has = form.f.receipt ? true : form.f.receipt === null ? false : !!form.e?.hasReceipt; const src = form.f.receipt ?? (has && form.e ? receiptUrl(form.e.id) : ''); const pdf = form.f.receipt ? form.f.receipt.startsWith('data:application/pdf') : false; return (
                <div className="row" style={{ gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  {has && (pdf ? <span className="preview-box" style={{ width: 120, height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>PDF</span>
                    : <a href={src} target="_blank" rel="noreferrer"><img src={src} alt="Bukti bayar" style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--line)' }} /></a>)}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label className="btn withic" style={{ cursor: 'pointer' }}><I n="upload" />{has ? 'Ganti bukti' : 'Upload bukti / foto nota'}
                      <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" capture="environment" style={{ display: 'none' }} onChange={(e) => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) void readReceipt(fl).then((d) => set({ receipt: d, rname: fl.name })).catch((er: Error) => setErr(er.message)); }} /></label>
                    {has && <div className="row" style={{ gap: 10 }}><a className="linkbtn" style={{ padding: 0 }} href={src} target="_blank" rel="noreferrer">Lihat</a><button type="button" className="linkbtn" style={{ padding: 0, color: 'var(--accent)' }} onClick={() => set({ receipt: null, rname: '' })}>Hapus bukti</button></div>}
                    <span className="hint">{form.f.rname || 'Foto (JPG/PNG) atau PDF. Di HP bisa langsung foto pakai kamera.'}</span>
                  </div>
                </div>); })()}
            </div>
            <div className="fld"><label className="lbl" htmlFor="x-s">Sumber dana</label><select className="inp" id="x-s" value={form.f.fund} onChange={(e) => set({ fund: e.target.value })}><option value="kas">Brankas / kas toko</option><option value="bank">Rekening bank</option></select><span className="hint">Uang dari laci kasir dicatat lewat Kas keluar di layar kasir, supaya hitungan shift cocok.</span></div>
          </div>
          {err && <p role="alert" className="alert">{err}</p>}
        </Drawer>
      )}
      {del && (
        <Modal title={`Hapus pengeluaran ${rp(del.amount)}?`} width={460} onClose={() => setDel(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setDel(null)}>Batal</button><button className="btn btn-danger" onClick={() => { const d = del; setDel(null); void api(`/finance/expenses/${d.id}/void`, { method: 'POST' }).then(() => { setMsg({ t: 'Pengeluaran dihapus', ok: true }); return load(); }).catch((e: Error) => setMsg({ t: e.message, ok: false })); }}>Hapus</button></>}>
          <p className="muted" style={{ margin: 0 }}>{del.category} · {del.note}. Laporan Pengeluaran dan Laba ikut berubah.</p>
        </Modal>
      )}
    </>
  );
}
