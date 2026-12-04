'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

/* Data Utang — persis preview utangHTML + utDrawerHTML: kartu, aging, pilih banyak, detail & bayar. */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Act, I } from '@/components/act';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { dateID, rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';
import { Drawer, Msg, SearchBox } from '@/components/ui';

interface Pay { id: string; amount: number; paidAt: string; recordedAt: string; note: string | null; method: string; bank: string | null; by: string }
interface P { id: string; poId: string; poNumber: string; branchId: string; supplierName: string; total: number; paid: number; status: string; dueDate: string | null; debtDate: string; awal: number; adj: number; outstanding: number; paidOffAt: string | null; payments: Pay[] }
const AGING: [string, string, (x: number) => boolean][] = [['', 'Semua', () => true], ['0-30', '0–30 hari', (x) => x <= 30], ['31-60', '31–60 hari', (x) => x > 30 && x <= 60], ['61-90', '61–90 hari', (x) => x > 60 && x <= 90], ['90+', '> 90 hari', (x) => x > 90]];
const UT_ST: Record<string, string> = { Lunas: 'st-on', Sebagian: 'st-arc', 'Belum dibayar': 'st-blue', Dibatalkan: 'st-off' };
const DAY = 86_400_000;
const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const umur = (u: P) => Math.max(0, Math.floor((Date.now() - +new Date(u.debtDate)) / DAY));
const overdue = (u: P) => u.outstanding > 0 && !!u.dueDate && +new Date(u.dueDate) < Date.now() - DAY + 1;
const status = (u: P) => (u.outstanding <= 0 ? 'Lunas' : u.paid > 0 ? 'Sebagian' : 'Belum dibayar');
const rpS = (n: number) => (n < 0 ? '−' : '+') + rp(Math.abs(n));
type PF = { date: string; amount: string; method: string; bank: string; note: string };

export default function UtangPage() {
  const { me } = useSession();
  const router = useRouter();
  const short = (id: string) => (me.branches.find((b) => b.id === id)?.name ?? '-').replace('2M Sembako - ', '');
  const [rows, setRows] = useState<P[]>([]);
  const [banks, setBanks] = useState<string[]>([]);
  const [q, setQ] = useState(''); const [cab, setCab] = useCab(); const [st, setSt] = useState(''); const [age, setAge] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [dr, setDr] = useState<null | { type: 'view' | 'pay' | 'mpay'; id?: string }>(null);
  const [pf, setPf] = useState<PF>({ date: iso(new Date()), amount: '', method: 'Transfer Bank', bank: '', note: '' });
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(async () => setRows(await api<P[]>('/purchase/payables')), []);
  useEffect(() => { void load(); void api<{ name: string; isActive: boolean }[]>('/master/items?kind=BANK').then((r) => setBanks(r.filter((b) => b.isActive).map((b) => b.name))).catch(() => undefined); }, [load]);
  const base = rows.filter((u) => (!cab || u.branchId === cab) && `${u.poNumber} ${u.supplierName}`.toLowerCase().includes(q.toLowerCase()));
  const open = base.filter((u) => u.outstanding > 0);
  const ag = AGING.find((a) => a[0] === age)![2];
  const shown = base.filter((u) => (!st || status(u) === st || (st === 'Lewat jatuh tempo' && overdue(u))) && (!age || (u.outstanding > 0 && ag(umur(u)))));
  const cur = dr?.id ? rows.find((r) => r.id === dr.id) : undefined;
  const startPay = (u?: P, type: 'pay' | 'mpay' = 'pay') => { setErr(''); setPf({ date: iso(new Date()), amount: u ? String(u.outstanding) : '', method: 'Transfer Bank', bank: '', note: '' }); setDr({ type, id: u?.id }); };
  const body = (amount: number) => ({ amount, paidAt: `${pf.date}T12:00:00`, method: pf.method, bank: pf.bank || undefined, note: pf.note || undefined });
  const doPay = async () => {
    if (!cur) return; const j = Number(pf.amount); setErr('');
    if (!j || j > cur.outstanding) return setErr(`Jumlah harus 1 sampai ${rp(cur.outstanding)}`);
    if (pf.date > iso(new Date())) return setErr('Tanggal bayar tidak boleh di masa depan');
    try { await api(`/purchase/payables/${cur.id}/pay`, { method: 'POST', json: body(j) }); setMsg({ t: `Pembayaran ${rp(j)} untuk ${cur.poNumber} dicatat`, ok: true }); setDr({ type: 'view', id: cur.id }); await load(); } catch (e) { setErr((e as Error).message); }
  };
  const doMulti = async () => {
    const us = rows.filter((r) => sel.includes(r.id) && r.outstanding > 0); setErr('');
    try { for (const u of us) await api(`/purchase/payables/${u.id}/pay`, { method: 'POST', json: body(u.outstanding) }); setMsg({ t: `${us.length} hutang dilunasi · ${rp(us.reduce((a, u) => a + u.outstanding, 0))}`, ok: true }); setSel([]); setDr(null); await load(); } catch (e) { setErr((e as Error).message); await load(); }
  };
  const voidPay = async (p: Pay) => { if (!window.confirm(`Hapus pembayaran ${rp(p.amount)} tanggal ${dateID(p.paidAt)}? Sisa hutang bertambah lagi.`)) return; try { await api(`/purchase/payments/${p.id}/void`, { method: 'POST' }); setMsg({ t: 'Pembayaran dihapus', ok: true }); await load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const payForm = (max: number, multi?: boolean) => (
    <div className="grid2">
      <div className="fld"><label className="lbl" htmlFor="py-t">Tanggal bayar *</label><input className="inp" id="py-t" type="date" max={iso(new Date())} value={pf.date} onChange={(e) => setPf({ ...pf, date: e.target.value })} /></div>
      {!multi && <div className="fld"><label className="lbl" htmlFor="py-j">Jumlah *</label><input className="inp" id="py-j" inputMode="numeric" value={pf.amount} onChange={(e) => setPf({ ...pf, amount: e.target.value.replace(/\D/g, '') })} /><span className="hint">Maksimal {rp(max)} (sisa)</span></div>}
      <div className="fld"><label className="lbl" htmlFor="py-m">Metode *</label><select className="inp" id="py-m" value={pf.method} onChange={(e) => setPf({ ...pf, method: e.target.value })}><option>Tunai</option><option>Transfer Bank</option></select></div>
      <div className="fld"><label className="lbl" htmlFor="py-b">Dari rekening</label><select className="inp" id="py-b" value={pf.bank} onChange={(e) => setPf({ ...pf, bank: e.target.value })}><option value="">-</option>{banks.map((b) => <option key={b}>{b}</option>)}</select></div>
      <div className="fld" style={{ gridColumn: '1/-1' }}><label className="lbl" htmlFor="py-c">Catatan</label><input className="inp" id="py-c" value={pf.note} onChange={(e) => setPf({ ...pf, note: e.target.value })} /></div>
      {err && <span className="err" style={{ gridColumn: '1/-1' }}>{err}</span>}
    </div>
  );

  const pg = usePager(shown, 'hutang');
  return (
    <>
      <div className="row between"><div><h1 className="h1">Data Utang</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 760 }}>Hutang ke supplier, dibuat otomatis saat PO disetujui dan menyesuaikan barang yang diterima. Setiap pembayaran mencatat tanggal bayar; tanggal pelunasan terisi saat sisa menjadi Rp0.</p></div></div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="cards5">
        <div className="mcard"><span>Total hutang</span><b>{rp(base.reduce((a, u) => a + u.total, 0))}</b><span>{base.length} hutang</span></div>
        <div className="mcard"><span>Total dibayar</span><b style={{ color: 'var(--success)' }}>{rp(base.reduce((a, u) => a + u.paid, 0))}</b><span>{base.filter((u) => u.outstanding <= 0).length} lunas</span></div>
        <div className="mcard"><span>Sisa hutang</span><b style={{ color: 'var(--brand)' }}>{rp(open.reduce((a, u) => a + u.outstanding, 0))}</b><span>{open.length} belum lunas / sebagian</span></div>
        <div className="mcard"><span>Lewat jatuh tempo</span><b style={{ color: 'var(--accent)' }}>{rp(base.filter(overdue).reduce((a, u) => a + u.outstanding, 0))}</b><span>{base.filter(overdue).length} hutang</span></div>
      </div>
      <div className="aging" role="group" aria-label="Umur hutang (sisa)">
        {AGING.map(([k, l, f]) => { const xs = open.filter((u) => f(umur(u))); return <button key={k} aria-pressed={age === k} onClick={() => setAge(k)}>{l}<b>{rp(xs.reduce((a, u) => a + u.outstanding, 0))}</b>{xs.length} hutang</button>; })}
      </div>
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="No. PO atau supplier…" />
        {me.branches.length > 1 && <><label className="sr" htmlFor="ucab">Cabang</label><select className="sel" id="ucab" value={cab} onChange={(e) => setCab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}</select></>}
        <label className="sr" htmlFor="ust">Status</label>
        <select className="sel" id="ust" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Semua status</option>{['Belum dibayar', 'Sebagian', 'Lunas', 'Lewat jatuh tempo'].map((s) => <option key={s}>{s}</option>)}</select>
        <div style={{ flex: 1 }} />
        {sel.length > 0 && <button className="btn btn-blue" onClick={() => startPay(undefined, 'mpay')}>Bayar {sel.length} hutang</button>}
        <button className="btn withic" onClick={() => exportCsv('data-utang', ['No. PO', 'Cabang', 'Supplier', 'Jumlah awal', 'Penyesuaian', 'Dibayar', 'Sisa', 'Tanggal hutang', 'Jatuh tempo', 'Status', 'Tgl bayar terakhir', 'Tgl pelunasan', 'Riwayat pembayaran'], shown.map((u) => [u.poNumber, short(u.branchId), u.supplierName, u.awal, u.adj, u.paid, u.outstanding, iso(new Date(u.debtDate)), u.dueDate ? iso(new Date(u.dueDate)) : '', status(u), u.payments.length ? iso(new Date(u.payments[u.payments.length - 1].paidAt)) : '', u.paidOffAt ? iso(new Date(u.paidOffAt)) : '', u.payments.map((p) => `${iso(new Date(p.paidAt))} ${p.amount} ${p.method}`).join(' | ')]))}><I n="download" />Export Excel</button>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 1180 }}>
        <thead><tr><th><span className="sr">Pilih</span></th><th>No. PO</th><th>Cabang</th><th>Supplier</th><th className="num">Jumlah awal</th><th className="num">Penyesuaian</th><th className="num">Dibayar</th><th className="num">Sisa</th><th>Tanggal hutang</th><th>Jatuh tempo</th><th>Status</th><th>Tgl bayar terakhir</th><th>Tgl pelunasan</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
        <tbody>
          {pg.rows.map((u) => { const s = status(u), last = u.payments[u.payments.length - 1], can = u.outstanding > 0; return (
            <tr key={u.id}>
              <td>{can && <input type="checkbox" checked={sel.includes(u.id)} aria-label={`Pilih ${u.poNumber}`} onChange={(e) => setSel(e.target.checked ? [...sel, u.id] : sel.filter((x) => x !== u.id))} />}</td>
              <td className="nw"><b>{u.poNumber}</b></td><td>{short(u.branchId)}</td><td>{u.supplierName}</td>
              <td className="num">{rp(u.awal)}</td><td className="num">{u.adj ? <span className="minus">{rpS(u.adj)}</span> : <span className="muted">-</span>}</td>
              <td className="num">{rp(u.paid)}</td><td className="num"><b>{rp(u.outstanding)}</b></td>
              <td style={{ whiteSpace: 'nowrap' }}>{dateID(u.debtDate)}<br /><span className="hint">{umur(u)} hari</span></td>
              <td style={{ whiteSpace: 'nowrap' }}>{u.dueDate ? dateID(u.dueDate) : '-'}{overdue(u) && <><br /><span className="flag up">Lewat {Math.floor((Date.now() - +new Date(u.dueDate!)) / DAY)} hari</span></>}</td>
              <td><span className={`pill ${UT_ST[s]}`}>{s}</span></td>
              <td style={{ whiteSpace: 'nowrap' }}>{last ? dateID(last.paidAt) : '-'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{u.paidOffAt ? <b>{dateID(u.paidOffAt)}</b> : '-'}</td>
              <td className="act"><Act label="Detail" onClick={() => setDr({ type: 'view', id: u.id })} />{can && <Act label="Bayar" onClick={() => startPay(u)} />}</td>
            </tr>); })}
          {shown.length === 0 && <tr><td colSpan={14} className="muted" style={{ textAlign: 'center', padding: 40 }}>Tidak ada hutang.</td></tr>}
        </tbody></table></div>{pg.bar}
        <div className="tblfoot"><span>{shown.length} hutang</span><span>Umur dihitung dari tanggal hutang (tanggal PO disetujui)</span></div>
      </div>

      {dr?.type === 'mpay' && (() => { const us = rows.filter((r) => sel.includes(r.id) && r.outstanding > 0); return (
        <Drawer title={`Bayar ${us.length} hutang sekaligus`} onClose={() => setDr(null)} footer={<><button className="btn" onClick={() => setDr(null)}>Batal</button><button className="btn btn-blue" onClick={() => void doMulti()}>Lunasi semua</button></>}>
          <div className="preview-box">{us.map((u) => <div className="row" key={u.id}><span>{u.poNumber}<br /><span className="hint">{u.supplierName}</span></span><b>{rp(u.outstanding)}</b></div>)}<div className="row" style={{ borderTop: '1px solid var(--line)', paddingTop: 6 }}><span>Total dilunasi</span><b>{rp(us.reduce((a, u) => a + u.outstanding, 0))}</b></div></div>
          {payForm(0, true)}
          <span className="hint">Setiap hutang dilunasi penuh dan mendapat catatan pembayaran sendiri dengan tanggal yang sama.</span>
        </Drawer>); })()}
      {cur && dr && dr.type !== 'mpay' && (
        <Drawer title={`${dr.type === 'pay' ? 'Bayar hutang' : 'Detail hutang'} · ${cur.poNumber}`} onClose={() => setDr(null)}
          footer={<><button className="btn" onClick={() => setDr(null)} style={{ marginRight: 'auto' }}>Tutup</button>{dr.type === 'pay' ? <button className="btn btn-blue" onClick={() => void doPay()}>Simpan pembayaran</button> : cur.outstanding > 0 && <button className="btn btn-blue" onClick={() => startPay(cur)}>Bayar</button>}</>}>
          <div className="kv"><div><span>Supplier</span><b>{cur.supplierName}</b></div><div><span>Cabang</span>{short(cur.branchId)}</div><div><span>Tanggal hutang</span>{dateID(cur.debtDate)}</div><div><span>Jatuh tempo</span>{cur.dueDate ? dateID(cur.dueDate) : '-'}{overdue(cur) && <> <span className="flag up">lewat</span></>}</div></div>
          <div className="preview-box">
            <div className="row"><span>Jumlah awal (PO disetujui)</span><b>{rp(cur.awal)}</b></div>
            {cur.adj !== 0 && <div className="row"><span>Penyesuaian barang kurang</span><b className="minus">{rpS(cur.adj)}</b></div>}
            <div className="row"><span>Total dibayar</span><b>{rp(cur.paid)}</b></div>
            <div className="row"><span>Sisa</span><b style={{ fontSize: 16, color: 'var(--brand)' }}>{rp(cur.outstanding)}</b></div>
            {cur.paidOffAt && <div className="row"><span>Tanggal pelunasan</span><b style={{ color: 'var(--success)' }}>{dateID(cur.paidOffAt)}</b></div>}
          </div>
          {dr.type === 'pay' && <><h3 className="h3s">Pembayaran baru</h3>{payForm(cur.outstanding)}</>}
          <h3 className="h3s">Riwayat pembayaran</h3>
          {cur.payments.length ? (
            <div className="scroll panel" style={{ padding: 0 }}><table className="tbl"><thead><tr><th>Tanggal bayar</th><th className="num">Jumlah</th><th>Metode</th><th>Oleh</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
              <tbody>{cur.payments.map((b) => <tr key={b.id}><td>{dateID(b.paidAt)}</td><td className="num">{rp(b.amount)}</td><td>{b.method}{b.bank && <><br /><span className="hint">{b.bank}</span></>}{b.note && <><br /><span className="hint">{b.note}</span></>}</td><td style={{ fontSize: 12.5 }}>{b.by}<br /><span className="hint">dicatat {new Date(b.recordedAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</span></td><td className="act"><Act label="Hapus" onClick={() => void voidPay(b)} /></td></tr>)}</tbody></table></div>
          ) : <p className="muted" style={{ margin: 0 }}>Belum ada pembayaran.</p>}
          <button className="linkbtn" onClick={() => router.push(`/transaksi/po?q=${encodeURIComponent(cur.poNumber)}`)} style={{ alignSelf: 'flex-start', padding: 0 }}>Lihat {cur.poNumber} →</button>
        </Drawer>
      )}
    </>
  );
}
