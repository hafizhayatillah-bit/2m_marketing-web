'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { IconPrint } from '@/components/icons';
import { InvoiceDialog } from '@/components/invoice-dialog';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { rp } from '@/lib/fmt';
import { n0 } from '@/lib/stock';
import { useSession } from '@/lib/session';
import { Drawer, Modal, Msg, SearchBox } from '@/components/ui';

interface Sale { id: string; invoiceNo: string; createdAt: string; branchId: string; customer: string; toBranch: boolean; cashier: string; subtotal: number; rounding: number; total: number; paid: number; change: number; status: 'Lunas' | 'Piutang' | 'Retur sebagian' | 'Void'; voidReason: string | null; payments: { method: string; amount: number }[]; lines: { id: string; name: string; unitName: string; qty: number; returnedQty: number; unitPrice: number }[] }
const MN: Record<string, string> = { TUNAI: 'Tunai', QRIS: 'QRIS', TRANSFER: 'Transfer Bank', PIUTANG: 'Piutang' };
const PILL: Record<Sale['status'], string> = { Lunas: 'st-on', Piutang: 'st-blue', 'Retur sebagian': 'st-arc', Void: 'st-red' };
const wib = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
const addD = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export default function RiwayatPage() {
  const { me } = useSession();
  const canVoid = me.role === 'SUPERADMIN' || me.role === 'KEPALA_CABANG';
  const today = wib(new Date());
  const [per, setPer] = useState('hari');
  const [d1, setD1] = useState(addD(today, -1));
  const [d2, setD2] = useState(today);
  const [rows, setRows] = useState<Sale[]>([]);
  const [q, setQ] = useState('');
  const [f, setF] = useState({ cab: '', j: '', m: '', st: '' });
  const [gcab, setGcab] = useCab();
  useEffect(() => { setF((x) => ({ ...x, cab: gcab })); }, [gcab]);
  const [view, setView] = useState<Sale | null>(null);
  const [ret, setRet] = useState<{ s: Sale; q: Record<string, string>; k: Record<string, boolean>; why: string; via: string; err: string } | null>(null);
  const [vd, setVd] = useState<{ s: Sale; why: string } | null>(null);
  const [print, setPrint] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const [a, b] = per === 'hari' ? [today, today] : per === 'kemarin' ? [addD(today, -1), addD(today, -1)] : per === '7' ? [addD(today, -6), today] : [d1, d2];
  const load = useCallback(() => api<Sale[]>(`/sales/list?from=${encodeURIComponent(new Date(`${a}T00:00:00+07:00`).toISOString())}&to=${encodeURIComponent(new Date(`${b}T23:59:59+07:00`).toISOString())}`).then(setRows).catch((e: Error) => setMsg({ t: e.message, ok: false })), [a, b]);
  useEffect(() => { void load(); }, [load]);
  const bn = (id: string) => me.branches.find((x) => x.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const shown = rows.filter((t) => (!f.cab || t.branchId === f.cab) && (!f.st || t.status === f.st) && (!f.m || t.payments.some((p) => MN[p.method] === f.m)) && (!f.j || (f.j === 'cab') === t.toBranch) && (!q || `${t.invoiceNo} ${t.customer} ${t.cashier}`.toLowerCase().includes(q.toLowerCase())));
  const act = shown.filter((t) => t.status !== 'Void'), omzet = act.reduce((s, t) => s + t.total, 0);
  const methods = (t: Sale) => (t.payments.length > 1 ? `Campuran (${t.payments.map((p) => MN[p.method] ?? p.method).join(' + ')})` : MN[t.payments[0]?.method ?? ''] ?? '-');
  const hhmm = (s: string) => new Date(s).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const retN = ret ? ret.s.lines.reduce((s, l) => s + Math.min(l.qty - l.returnedQty, Number(ret.q[l.id]) || 0) * l.unitPrice, 0) : 0;
  const doRet = async () => {
    if (!ret) return;
    const items = ret.s.lines.map((l) => ({ lineId: l.id, qty: Math.min(l.qty - l.returnedQty, Number(ret.q[l.id]) || 0), damaged: !!ret.k[l.id] })).filter((i) => i.qty > 0);
    if (!items.length) return setRet({ ...ret, err: 'Isi jumlah retur' });
    if (ret.why.trim().length < 3) return setRet({ ...ret, err: 'Alasan wajib diisi' });
    try { await api(`/sales/${ret.s.id}/return`, { method: 'POST', json: { items, refundMethod: ret.via, reason: ret.why } }); setRet(null); setMsg({ t: `Retur ${rp(Math.ceil(retN / 100) * 100)} diproses`, ok: true }); void load(); }
    catch (e) { setRet({ ...ret, err: (e as Error).message.includes('shift') ? `Tidak ada shift yang buka di ${bn(ret.s.branchId)}. Pilih Transfer atau QRIS, atau buka shift dulu.` : (e as Error).message }); }
  };
  const pg = usePager(shown, 'transaksi');
  return (
    <>
      <div><h1 className="h1">Riwayat Transaksi</h1><p className="muted" style={{ margin: '4px 0 0' }}>Semua penjualan dari layar kasir. Void hanya Superadmin/Kepala Cabang dengan alasan; stok kembali otomatis.</p></div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="cards5">
        <div className="mcard"><span>Total transaksi</span><b>{n0(act.length)}</b><span>{shown.length - act.length} void</span></div>
        <div className="mcard"><span>Total pendapatan</span><b>{rp(omzet)}</b><span>Setelah pembulatan</span></div>
        <div className="mcard"><span>Item terjual</span><b>{n0(act.reduce((s, t) => s + t.lines.reduce((x, l) => x + l.qty - l.returnedQty, 0), 0))}</b><span>Dalam satuan jual</span></div>
        <div className="mcard"><span>Rata-rata transaksi</span><b>{rp(act.length ? omzet / act.length : 0)}</b><span>Per struk</span></div>
      </div>
      <div className="toolbar">
        <div className="segs" role="group" aria-label="Periode">{([['hari', 'Hari ini'], ['kemarin', 'Kemarin'], ['7', '7 hari'], ['custom', 'Pilih tanggal']] as const).map(([k, l]) => <button key={k} aria-pressed={per === k} onClick={() => setPer(k)}>{l}</button>)}</div>
        {per === 'custom' && <><label className="sr" htmlFor="td1">Dari</label><input className="sel" type="date" id="td1" value={d1} onChange={(e) => setD1(e.target.value)} /><span className="muted">s/d</span><label className="sr" htmlFor="td2">Sampai</label><input className="sel" type="date" id="td2" value={d2} onChange={(e) => setD2(e.target.value)} /></>}
      </div>
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="No. invoice, pelanggan, kasir…" />
        {me.branches.length > 1 && <select className="sel" aria-label="Cabang" value={f.cab} onChange={(e) => setGcab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((x) => <option key={x.id} value={x.id}>{bn(x.id)}</option>)}</select>}
        <select className="sel" aria-label="Jenis" value={f.j} onChange={(e) => setF({ ...f, j: e.target.value })}><option value="">Semua penjualan</option><option value="kons">Pelanggan</option><option value="cab">Ke cabang rekan</option></select>
        <select className="sel" aria-label="Metode" value={f.m} onChange={(e) => setF({ ...f, m: e.target.value })}><option value="">Semua metode</option>{['Tunai', 'QRIS', 'Transfer Bank', 'Piutang'].map((m) => <option key={m}>{m}</option>)}</select>
        <select className="sel" aria-label="Status" value={f.st} onChange={(e) => setF({ ...f, st: e.target.value })}><option value="">Semua status</option>{['Lunas', 'Piutang', 'Retur sebagian', 'Void'].map((m) => <option key={m}>{m}</option>)}</select>
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => exportCsv('riwayat-transaksi', ['No. invoice', 'Waktu', 'Pelanggan', 'Cabang', 'Produk', 'Satuan', 'Qty', 'Harga', 'Total struk', 'Metode', 'Status', 'Kasir'], shown.flatMap((t) => t.lines.map((l) => [t.invoiceNo, new Date(t.createdAt).toLocaleString('id-ID'), t.customer, bn(t.branchId), l.name, l.unitName, l.qty, l.unitPrice, t.total, methods(t), t.status, t.cashier])))}><I n="download" />Export Excel</button>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 1000 }}>
          <thead><tr><th>No. invoice</th><th>Waktu</th><th>Pelanggan</th><th>Cabang</th><th className="num">Total</th><th>Metode</th><th>Status</th><th>Kasir</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((t) => (
              <tr key={t.id}>
                <td className="nw"><b>{t.invoiceNo}</b></td><td className="nw">{new Date(t.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} {hhmm(t.createdAt)}</td><td>{t.customer}</td><td>{bn(t.branchId)}</td>
                <td className="num"><b>{rp(t.total)}</b></td><td>{methods(t)}</td><td><span className={`pill ${PILL[t.status]}`}>{t.status}</span></td><td style={{ fontSize: 12.5 }}>{t.cashier}</td>
                <td className="act"><Act label="Lihat struk" onClick={() => setView(t)} />{t.status !== 'Void' && <button className="linkbtn" onClick={() => setRet({ s: t, q: {}, k: {}, why: '', via: 'TUNAI', err: '' })}>Retur</button>}{t.status !== 'Void' && t.status !== 'Retur sebagian' && canVoid && <Act label="Void" onClick={() => setVd({ s: t, why: '' })} />}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 40 }}>Tidak ada transaksi di periode ini.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}<div className="tblfoot"><span>{shown.length} transaksi</span><span>Format: kode cabang + bulan tahun + urut</span></div></div>

      {view && (
        <Drawer title={`Struk ${view.invoiceNo}`} onClose={() => setView(null)} footer={<><button className="btn withic" onClick={() => setPrint(view.id)}><IconPrint />Cetak invoice</button><button className="btn" style={{ marginLeft: 'auto' }} onClick={() => setView(null)}>Tutup</button></>}>
          <div className="receipt">
            <div style={{ textAlign: 'center' }}><b>2M SEMBAKO</b><br />{bn(view.branchId)}<br /><span className="hint">{view.invoiceNo} · {new Date(view.createdAt).toLocaleString('id-ID')}<br />Kasir {view.cashier} · {view.customer}</span></div><hr />
            {view.lines.map((l) => <div key={l.id}><div>{l.name}</div><div className="row between"><span>{l.qty} {l.unitName.toLowerCase()} × {rp(l.unitPrice)}{l.returnedQty ? ` (retur ${l.returnedQty})` : ''}</span><span>{rp(l.qty * l.unitPrice)}</span></div></div>)}
            <hr /><div className="row between"><span>Subtotal</span><span>{rp(view.subtotal)}</span></div>
            {view.rounding !== 0 && <div className="row between"><span>Pembulatan</span><span>+{rp(view.rounding)}</span></div>}
            <div className="row between"><b>TOTAL</b><b>{rp(view.total)}</b></div>
            {view.payments.map((p, i) => <div className="row between" key={i}><span>{MN[p.method] ?? p.method}</span><span>{rp(p.amount)}</span></div>)}
            {view.change > 0 && <div className="row between"><span>Kembalian</span><span>{rp(view.change)}</span></div>}
            <hr /><div style={{ textAlign: 'center' }}>{view.status === 'Void' ? '*** VOID ***' : 'Terima kasih'}</div>
          </div>
          {view.voidReason && <div className="warnbox" style={{ background: 'var(--accent-50)', color: 'var(--accent)' }}>Void: {view.voidReason}</div>}
        </Drawer>
      )}
      {print && <InvoiceDialog saleId={print} onClose={() => setPrint('')} />}
      {ret && (
        <Drawer title={`Retur ${ret.s.invoiceNo}`} onClose={() => setRet(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setRet(null)}>Batal</button><button className="btn btn-red" onClick={() => void doRet()}>Proses retur</button></>}>
          <p className="muted" style={{ margin: 0 }}>Pilih jumlah yang dikembalikan. Stok kembali ke {bn(ret.s.branchId)} (kecuali ditandai rusak → pengeluaran Stok Tidak Layak Jual). Uang bisa dikembalikan tunai (dari laci shift yang buka), lewat transfer, atau QRIS (tanpa perlu shift).</p>
          <div className="panel" style={{ padding: 0 }}><table className="tbl pricegrid" style={{ minWidth: 0 }}>
            <thead><tr><th>Produk</th><th className="num">Dibeli</th><th className="num">Retur</th><th>Kondisi</th></tr></thead>
            <tbody>{ret.s.lines.map((l) => <tr key={l.id}><td><b>{l.name}</b><br /><span className="hint">{l.unitName} × {rp(l.unitPrice)}{l.returnedQty ? ` · sudah diretur ${l.returnedQty}` : ''}</span></td><td className="num">{l.qty}</td>
              <td className="num"><input className="cellinp" inputMode="numeric" aria-label={`Retur ${l.name}`} value={ret.q[l.id] ?? '0'} onChange={(e) => { const v = Math.min(l.qty - l.returnedQty, Number(e.target.value.replace(/\D/g, '')) || 0); setRet({ ...ret, q: { ...ret.q, [l.id]: String(v) } }); }} /></td>
              <td><select className="cellinp left" aria-label="Kondisi" value={ret.k[l.id] ? 'r' : 'b'} onChange={(e) => setRet({ ...ret, k: { ...ret.k, [l.id]: e.target.value === 'r' } })}><option value="b">Baik, masuk stok</option><option value="r">Rusak</option></select></td></tr>)}</tbody>
          </table></div>
          <div className="fld"><label className="lbl" htmlFor="rt-a">Alasan *</label><input className="inp" id="rt-a" value={ret.why} onChange={(e) => setRet({ ...ret, why: e.target.value })} /></div>
          <div className="fld"><label className="lbl" htmlFor="rt-v">Cara pengembalian uang</label><select className="inp" id="rt-v" value={ret.via} onChange={(e) => setRet({ ...ret, via: e.target.value })}><option value="TUNAI">Tunai</option><option value="TRANSFER">Transfer</option><option value="QRIS">QRIS</option></select></div>
          <div className="preview-box"><div className="row"><span>Uang dikembalikan</span><b>{rp(Math.ceil(retN / 100) * 100)}</b></div></div>
          {ret.err && <span className="err">{ret.err}</span>}
        </Drawer>
      )}
      {vd && (
        <Modal title={`Void ${vd.s.invoiceNo}?`} onClose={() => setVd(null)} footer={<><button className="btn" onClick={() => setVd(null)}>Batal</button><button className="btn btn-red" onClick={() => void (async () => { try { await api(`/sales/${vd.s.id}/void`, { method: 'POST', json: { reason: vd.why } }); setVd(null); setMsg({ t: `${vd.s.invoiceNo} di-void, stok kembali`, ok: true }); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } })()}>Void transaksi</button></>}>
          <p style={{ margin: 0 }}>Transaksi {rp(vd.s.total)} dibatalkan seluruhnya, stok dikembalikan. Struk ditandai VOID dan tetap tersimpan untuk audit.</p>
          <div className="fld"><label className="lbl" htmlFor="vd-w">Alasan *</label><input className="inp" id="vd-w" value={vd.why} onChange={(e) => setVd({ ...vd, why: e.target.value })} /></div>
        </Modal>
      )}
    </>
  );
}
