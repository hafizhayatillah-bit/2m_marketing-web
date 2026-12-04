'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

import { Act, I } from '@/components/act';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { rp } from '@/lib/fmt';
import { fmtQty, n0, ST_LABEL, stState, type StockRow } from '@/lib/stock';
import { useSession } from '@/lib/session';
import { ImportExport } from '@/components/import-export';
import { Drawer, Msg, SearchBox } from '@/components/ui';

const ALASAN = ['Stok opname', 'Rusak', 'Kedaluwarsa', 'Hilang', 'Salah input', 'Bonus supplier', 'Sampel/promosi', 'Lainnya'];
const LOSS = ['Rusak', 'Kedaluwarsa', 'Hilang'];
type Dr = null | { type: 'adj'; p: StockRow; jenis: 'tambah' | 'kurang' | 'set'; q: string; u: number; r: string; c: string } | { type: 'mass'; ids: string[]; f: Record<string, string>; r: Record<string, string> } | { type: 'mm'; p: StockRow; min: string; max: string; hint: string };

export default function DataBarangPage() {
  const { me } = useSession();
  const router = useRouter();
  const sa = me.role === 'SUPERADMIN';
  const [cab, setCab] = useCab();
  const qb = cab || 'all'; // '' = semua cabang (stok dijumlahkan)
  const one = cab !== '';
  const [rows, setRows] = useState<StockRow[]>([]);
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [dr, setDr] = useState<Dr>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  // Histori: '' = stok sekarang (live); tanggal = nilai stok yang dikunci saat cutoff hari itu.
  const [snapDate, setSnapDate] = useState('');
  const [snaps, setSnaps] = useState<{ cutoff: string; today: string; rows: { date: string; lockedAt: string; auto: boolean }[] }>({ cutoff: '20:00', today: '', rows: [] });
  const [snapAt, setSnapAt] = useState('');
  const [snapSrc, setSnapSrc] = useState('');
  const addDay = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const loadSnaps = useCallback(async () => { if (me.branches.length) try { setSnaps(await api<typeof snaps>(`/stock/snapshots/dates?branchId=${qb}`)); } catch { /* abaikan */ } }, [cab]);
  useEffect(() => { void loadSnaps(); setSnapDate(''); }, [loadSnaps]);
  const load = useCallback(async () => {
    if (!me.branches.length) return;
    try {
      if (snapDate) { const s = await api<{ rows: StockRow[]; lockedAt: string; source: string }>(`/stock/at?branchId=${qb}&date=${snapDate}`); setRows(s.rows); setSnapAt(s.lockedAt); setSnapSrc(s.source); }
      else { setRows(await api<StockRow[]>(`/stock?branchId=${qb}&q=`)); setSnapAt(''); }
    } catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  }, [cab, snapDate]);
  useEffect(() => { void load(); setSel([]); }, [load]);
  const hist = !!snapDate;
  const todayLocked = snaps.rows.some((r) => r.date === snaps.today);
  const fmtTgl = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  const bn = (id: string) => me.branches.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const shown = rows.filter((p) => `${p.name} ${p.code}`.toLowerCase().includes(q.toLowerCase()) && (!st || stState(p.available, p.min) === st));
  const nilai = shown.reduce((a, p) => a + p.onHand * p.modal, 0), jual = shown.reduce((a, p) => a + p.onHand * p.retail, 0), th = shown.filter((p) => p.reserved > 0);
  const save = async (lines: { productId: string; delta: number; reason: string }[], note?: string) => {
    setErr('');
    for (const l of lines) { const p = rows.find((x) => x.id === l.productId)!; if (p.onHand + l.delta < p.reserved) return setErr(`${p.name}: tidak bisa di bawah stok yang sedang tertahan (${n0(p.reserved)}). Lepas kuncinya dulu di halaman Stok Tertahan.`); }
    const ls = lines.filter((l) => l.delta !== 0);
    if (!ls.length) return setErr('Tidak ada perubahan stok');
    try { const r = await api<{ no: string; loss: number }>('/stock/adjust-batch', { method: 'POST', json: { branchId: cab, lines: ls, note } }); setDr(null); setSel([]); setMsg({ t: `${r.no} tersimpan${r.loss ? ` · pengeluaran Stok Tidak Layak Jual ${rp(r.loss)}` : ''}`, ok: true }); void load(); }
    catch (e) { setErr((e as Error).message); }
  };
  // Hitung pratinjau penyesuaian tunggal.
  const adjCalc = () => { if (dr?.type !== 'adj') return { delta: 0 }; const qty = Number(dr.q || 0) * (dr.p.units[dr.u]?.conversion ?? 1); return { delta: dr.q === '' ? 0 : dr.jenis === 'tambah' ? qty : dr.jenis === 'kurang' ? -qty : qty - dr.p.onHand }; };

  const pg = usePager(shown, 'produk');
  return (
    <>
      <div className="row between"><div><h1 className="h1">Data Barang</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 720 }}>Stok per cabang. Perubahan stok hanya lewat transaksi, transfer, atau penyesuaian; angka stok tidak pernah ditimpa langsung.</p></div>
        {!sa && <span className="ro">Penyesuaian stok hanya Superadmin</span>}</div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="toolbar">
        <label className="sr" htmlFor="fcab">Cabang</label><select className="sel" id="fcab" value={cab} disabled={me.branches.length < 2} onChange={(e) => setCab(e.target.value)}>{me.branches.length > 1 && <option value="">Semua cabang</option>}{me.branches.map((b) => <option key={b.id} value={b.id}>{bn(b.id)}</option>)}</select>
        <SearchBox value={q} onChange={setQ} placeholder="Cari produk…" />
        <div className="segs" role="group" aria-label="Tanggal stok">
          <button aria-pressed={!snapDate} onClick={() => setSnapDate('')}>Sekarang</button>
          <button aria-pressed={!!snaps.today && snapDate === addDay(snaps.today, -1)} onClick={() => snaps.today && setSnapDate(addDay(snaps.today, -1))}>Kemarin</button>
        </div>
        <button className="ibtn" aria-label="Hari sebelumnya" title="Hari sebelumnya" onClick={() => setSnapDate(addDay(snapDate || snaps.today, -1))}>‹</button>
        <label className="sr" htmlFor="fsd">Tanggal stok</label>
        <input className="sel" type="date" id="fsd" value={snapDate || snaps.today} max={snaps.today || undefined} onChange={(e) => setSnapDate(!e.target.value || (e.target.value === snaps.today && !todayLocked) ? '' : e.target.value)} title="Pilih tanggal untuk melihat stok saat cutoff hari itu" />
        <button className="ibtn" aria-label="Hari berikutnya" title="Hari berikutnya" disabled={!snapDate} onClick={() => { const n = addDay(snapDate, 1); setSnapDate(n >= snaps.today && !todayLocked ? '' : n > snaps.today ? '' : n); }}>›</button>
        <label className="sr" htmlFor="fst">Status</label><select className="sel" id="fst" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Semua status</option>{Object.entries(ST_LABEL).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
        <div style={{ flex: 1 }} />
        {hist && <button className="btn withic" onClick={() => exportCsv(`stok-${(one ? bn(cab) : 'semua cabang')}-${snapDate}`, ['Kode', 'Produk', 'Stok fisik', 'Tertahan', 'Tersedia', 'Satuan', 'Min', 'Max', 'Modal', 'Nilai stok', 'Harga retail', 'Nilai jual', 'Status'], shown.map((p) => [p.code, p.name, p.onHand, p.reserved, p.available, p.baseUnit, p.min, p.max, p.modal, p.onHand * p.modal, p.retail, p.onHand * p.retail, ST_LABEL[stState(p.available, p.min)][0]]))}>Export histori</button>}
        {sa && !hist && sel.length > 0 && <button className="btn btn-blue" onClick={() => { setErr(''); setDr({ type: 'mass', ids: sel, f: {}, r: {} }); }}>Penyesuaian massal ({sel.length})</button>}
        {!hist && one && <ImportExport kind="stock" query={`branchId=${cab}`} onDone={() => void load()} canImport={sa} />}
      </div>
      {hist
        ? <div className="banner" style={{ background: 'var(--brand-50)', color: 'var(--brand)' }}>Stok {(one ? bn(cab) : 'semua cabang')} per <b>{fmtTgl(snapDate)}</b> pukul {snapAt ? new Date(snapAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : snaps.cutoff} WIB · {snapSrc === 'kunci' ? 'nilai terkunci, tidak berubah walau stok bergerak setelahnya' : 'dihitung ulang dari riwayat mutasi stok (belum ada kunci harian di tanggal ini; stok tertahan tidak tercatat)'}. Hanya lihat. <button className="linkbtn" onClick={() => setSnapDate('')}>Kembali ke stok sekarang</button></div>
        : <p className="hint" style={{ margin: 0 }}>Nilai stok dikunci otomatis setiap hari pukul {snaps.cutoff} WIB (cutoff penjualan){todayLocked ? ' · hari ini sudah dikunci' : ''}. Pilih Kemarin, ‹ ›, atau tanggal mana pun untuk melihat stok hari-hari sebelumnya.{!one && ' Semua cabang: stok dijumlahkan; pilih satu cabang untuk penyesuaian, min/max, dan import.'}</p>}
      <div className="cards5">
        <div className="mcard"><span>Nilai stok (modal)</span><b>{rp(nilai)}</b><span>{shown.length} produk</span></div>
        <div className="mcard"><span>Nilai jual (harga retail)</span><b>{rp(jual)}</b><span>Stok fisik × harga</span></div>
        <div className="mcard"><span>Estimasi laba</span><b style={{ color: 'var(--success)' }}>{rp(jual - nilai)}</b><span>Nilai jual − modal</span></div>
        <div className="mcard"><span>Stok tertahan</span><b>{th.length} produk</b><span>{rp(th.reduce((a, p) => a + p.reserved * p.modal, 0))} {hist ? 'tertahan saat dikunci' : 'sedang dikunci checkout'}</span></div>
        <div className="mcard"><span>Perlu perhatian</span><b style={{ color: 'var(--accent)' }}>{shown.filter((p) => stState(p.available, p.min) !== 'ok').length}</b><span>Menipis atau habis</span></div>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 980 }}>
          <thead><tr>
            {sa && !hist && one && <th><input type="checkbox" aria-label="Pilih semua" checked={sel.length > 0 && sel.length === shown.length} onChange={(e) => setSel(e.target.checked ? shown.map((p) => p.id) : [])} /></th>}
            <th>Produk</th><th className="num">Stok fisik</th><th className="num">Tertahan</th><th className="num">Tersedia</th><th className="num">Min / Max</th><th className="num">Modal</th><th className="num">Nilai stok</th><th>Status</th>{!hist && <th className="act"><span className="sr">Aksi</span></th>}</tr></thead>
          <tbody>
            {pg.rows.map((p) => { const s = stState(p.available, p.min); return (
              <tr key={p.id}>
                {sa && !hist && one && <td><input type="checkbox" aria-label={`Pilih ${p.name}`} checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} /></td>}
                <td><b>{p.name}</b><br /><span className="muted" style={{ fontSize: 12 }}>{p.code}</span></td>
                <td className="num">{n0(p.onHand)} <span className="muted" style={{ fontSize: 12 }}>{p.baseUnit.toLowerCase()}</span><br /><span className="muted" style={{ fontSize: 12 }}>{fmtQty(p.units, p.onHand)}</span></td>
                <td className="num">{p.reserved && !hist ? <Link className="linkbtn" href="/stok/tertahan">{n0(p.reserved)}</Link> : <span className="muted">0</span>}</td>
                <td className="num"><b>{n0(p.available)}</b></td><td className="num">{n0(p.min)} / {n0(p.max)}</td><td className="num">{rp(p.modal)}</td><td className="num">{rp(p.onHand * p.modal)}</td>
                <td><span className={`pill ${ST_LABEL[s][1]}`}>{ST_LABEL[s][0]}</span></td>
                {!hist && <td className="act">
                  <Act label="Riwayat" onClick={() => router.push(`/stok/history?branchId=${qb}&productId=${p.id}`)} />
                  {one && <Act label="Min/Max" onClick={() => { setErr(''); setDr({ type: 'mm', p, min: String(p.min), max: String(p.max), hint: 'Minimum = rata-rata jual harian × 7 hari, maksimum = × 21 hari.' }); }} />}
                  {sa && one && <Act label="Sesuaikan" onClick={() => { setErr(''); setDr({ type: 'adj', p, jenis: 'set', q: '', u: 0, r: '', c: '' }); }} />}
                </td>}
              </tr>
            ); })}
            {shown.length === 0 && <tr><td colSpan={sa ? 10 : 9} className="muted" style={{ textAlign: 'center', padding: 36 }}>Tidak ada produk.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}<div className="tblfoot"><span>Cabang {(one ? bn(cab) : 'semua cabang')} · {shown.length} produk{hist ? ` · histori ${fmtTgl(snapDate)}` : ''}</span><span>Satuan stok = satuan dasar</span></div></div>

      {dr?.type === 'mm' && (
        <Drawer title={`Min / Max · ${dr.p.name}`} onClose={() => setDr(null)} footer={<><button className="btn" onClick={() => setDr(null)}>Batal</button><button className="btn btn-blue" onClick={() => void (async () => { const mn = Number(dr.min) || 0, mx = Number(dr.max) || 0; if (mx && mx < mn) return setErr('Maksimum harus ≥ minimum'); try { await api('/stock/minmax', { method: 'POST', json: { branchId: cab, productId: dr.p.id, min: mn, max: mx } }); setDr(null); setMsg({ t: 'Min/Max disimpan', ok: true }); void load(); } catch (e) { setErr((e as Error).message); } })()}>Simpan</button></>}>
          <p className="muted" style={{ margin: 0 }}>Cabang {(one ? bn(cab) : 'semua cabang')}. Dipakai untuk warna stok, saran restock, dan saran transfer. Satuan: {dr.p.baseUnit.toLowerCase()}.</p>
          <div className="grid2">
            <div className="fld"><label className="lbl" htmlFor="mm-min">Level minimum</label><input className="inp" id="mm-min" type="number" value={dr.min} onChange={(e) => setDr({ ...dr, min: e.target.value })} /></div>
            <div className="fld"><label className="lbl" htmlFor="mm-max">Level maksimum</label><input className="inp" id="mm-max" type="number" value={dr.max} onChange={(e) => setDr({ ...dr, max: e.target.value })} /></div>
          </div>
          <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => void api<{ avg: number; min: number; max: number }>(`/stock/avg-daily?branchId=${cab}&productId=${dr.p.id}`).then((r) => setDr({ ...dr, min: String(r.min), max: String(r.max), hint: `Rata-rata jual ${r.avg.toFixed(1)} ${dr.p.baseUnit.toLowerCase()}/hari (30 hari) → min ${r.min}, maks ${r.max}.` })).catch((e: Error) => setErr(e.message))}>Hitung dari penjualan 30 hari</button>
          <span className="hint">{dr.hint}</span>{err && <span className="err">{err}</span>}
        </Drawer>
      )}
      {dr?.type === 'adj' && (() => { const { delta } = adjCalc(); const p = dr.p; const after = p.onHand + delta; return (
        <Drawer title="Penyesuaian stok" onClose={() => setDr(null)} footer={<><span className="hint" style={{ marginRight: 'auto' }}>Tidak bisa diedit/dihapus setelah disimpan</span><button className="btn" onClick={() => setDr(null)}>Batal</button><button className="btn btn-blue" onClick={() => { if (!dr.r) return setErr('Pilih alasan'); if (dr.q === '') return setErr('Isi jumlah'); void save([{ productId: p.id, delta, reason: dr.r }], dr.c || undefined); }}>Simpan penyesuaian</button></>}>
          <div><b>{p.name}</b><br /><span className="muted">{p.code} · Cabang {(one ? bn(cab) : 'semua cabang')}</span></div>
          <div className="fld"><span className="lbl">Jenis</span><div className="segs" role="group" aria-label="Jenis penyesuaian" style={{ alignSelf: 'flex-start' }}>{([['tambah', 'Tambah'], ['kurang', 'Kurangi'], ['set', 'Set ke stok fisik']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={dr.jenis === k} onClick={() => setDr({ ...dr, jenis: k })}>{l}</button>)}</div></div>
          <div className="grid2">
            <div className="fld"><label className="lbl" htmlFor="aj-q">{dr.jenis === 'set' ? 'Hasil hitung fisik' : 'Jumlah'}</label><input className="inp" id="aj-q" type="number" min={0} value={dr.q} onChange={(e) => setDr({ ...dr, q: e.target.value })} /></div>
            <div className="fld"><label className="lbl" htmlFor="aj-u">Satuan</label><select className="inp" id="aj-u" value={dr.u} onChange={(e) => setDr({ ...dr, u: Number(e.target.value) })}>{p.units.map((u, i) => <option key={i} value={i}>{u.unitName}{i ? ` (${u.conversion} ${p.baseUnit.toLowerCase()})` : ''}</option>)}</select></div>
            <div className="fld"><label className="lbl" htmlFor="aj-r">Alasan *</label><select className="inp" id="aj-r" value={dr.r} onChange={(e) => setDr({ ...dr, r: e.target.value })}><option value="">Pilih alasan…</option>{ALASAN.map((a) => <option key={a}>{a}</option>)}</select></div>
            <div className="fld" style={{ gridColumn: '1/-1' }}><label className="lbl" htmlFor="aj-c">Catatan</label><textarea className="inp" id="aj-c" value={dr.c} onChange={(e) => setDr({ ...dr, c: e.target.value })} /></div>
          </div>
          <div className="preview-box">
            <div className="row"><span>Stok sebelum</span><b>{n0(p.onHand)} · {fmtQty(p.units, p.onHand)}</b></div>
            <div className="row"><span>Stok sesudah</span><b>{n0(after)} · {fmtQty(p.units, after)}</b></div>
            <div className="row"><span>Selisih</span><b className={delta >= 0 ? 'plus' : 'minus'}>{delta >= 0 ? '+' : ''}{n0(delta)} {p.baseUnit.toLowerCase()}</b></div>
            <div className="row"><span>Nilai selisih</span><b>{rp(delta * p.modal)}</b></div>
            {delta < 0 && LOSS.includes(dr.r) && <div className="warnbox">Dicatat sebagai pengeluaran &quot;Stok Tidak Layak Jual&quot; sebesar {rp(-delta * p.modal)}</div>}
          </div>
          {err && <span className="err">{err}</span>}
        </Drawer>
      ); })()}
      {dr?.type === 'mass' && (() => { const items = dr.ids.map((id) => rows.find((x) => x.id === id)!).filter(Boolean); const lines = items.filter((p) => dr.f[p.id] !== undefined && dr.f[p.id] !== '').map((p) => ({ productId: p.id, delta: Number(dr.f[p.id]) - p.onHand, reason: dr.r[p.id] ?? ALASAN[0]! })); const loss = lines.filter((l) => l.delta < 0 && LOSS.includes(l.reason)).reduce((a, l) => a + -l.delta * (rows.find((x) => x.id === l.productId)?.modal ?? 0), 0); return (
        <Drawer wide title={`Penyesuaian massal · ${items.length} produk`} onClose={() => setDr(null)} footer={<><button className="btn" onClick={() => setDr(null)}>Batal</button><button className="btn btn-blue" onClick={() => void save(lines)}>Simpan semua</button></>}>
          <p className="muted" style={{ margin: 0 }}>Cabang {(one ? bn(cab) : 'semua cabang')}. Isi hasil hitung fisik dalam satuan dasar; kosongkan baris yang tidak berubah. Semua baris disimpan sebagai satu nomor ADJ.</p>
          <div className="scroll panel" style={{ padding: 0 }}><table className="tbl pricegrid" style={{ minWidth: 700 }}>
            <thead><tr><th>Produk</th><th className="num">Stok sistem</th><th className="num">Hitung fisik</th><th className="num">Selisih</th><th>Alasan</th></tr></thead>
            <tbody>{items.map((p) => { const v = dr.f[p.id]; const dd = v === undefined || v === '' ? null : Number(v) - p.onHand; return (
              <tr key={p.id}><td><b>{p.name}</b><br /><span className="muted" style={{ fontSize: 12 }}>{p.baseUnit}</span></td><td className="num">{n0(p.onHand)}</td>
                <td className="num"><input className="cellinp" inputMode="numeric" aria-label={`Hitung fisik ${p.name}`} value={v ?? ''} onChange={(e) => setDr({ ...dr, f: { ...dr.f, [p.id]: e.target.value.replace(/\D/g, '') } })} /></td>
                <td className="num">{dd === null ? '-' : <span className={dd >= 0 ? 'plus' : 'minus'}>{dd >= 0 ? '+' : ''}{n0(dd)}</span>}</td>
                <td><select className="cellinp left" aria-label={`Alasan ${p.name}`} value={dr.r[p.id] ?? ALASAN[0]} onChange={(e) => setDr({ ...dr, r: { ...dr.r, [p.id]: e.target.value } })}>{ALASAN.map((a) => <option key={a}>{a}</option>)}</select></td></tr>
            ); })}</tbody></table></div>
          <div className="preview-box"><div className="row between"><span>Baris berubah</span><b>{lines.filter((l) => l.delta).length}</b></div><div className="row between"><span>Nilai selisih</span><b>{rp(lines.reduce((a, l) => a + l.delta * (rows.find((x) => x.id === l.productId)?.modal ?? 0), 0))}</b></div>{loss > 0 && <div className="warnbox">Pengeluaran &quot;Stok Tidak Layak Jual&quot; {rp(loss)}</div>}</div>
          {err && <span className="err">{err}</span>}
        </Drawer>
      ); })()}
    </>
  );
}
