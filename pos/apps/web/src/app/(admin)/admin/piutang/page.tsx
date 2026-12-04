'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

/* Data Piutang — persis preview piutangHTML + piDrawer: per invoice, aging, bayar massal FIFO, saldo lama. */
import { useCallback, useEffect, useState } from 'react';
import { Act, I } from '@/components/act';
import { api } from '@/lib/api';
import { exportCsv, isoDate, pickCsv } from '@/lib/csv';
import { dateID, rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';
import { Drawer, Modal, Msg, SearchBox } from '@/components/ui';

interface Pay { id: string; paidAt: string; recordedAt: string; method: string; note: string | null; amount: number; by: string }
interface R { ref: string; invoiceNo: string; manual: boolean; branchId: string; customerId: string; customer: string; phone: string | null; date: string; dueDate: string; amount: number; payments: Pay[]; paid: number; outstanding: number; paidOffAt: string | null }
interface C { id: string; name: string; isActive: boolean }
const DAY = 86_400_000;
const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const T = () => iso(new Date());
const umur = (p: R) => Math.max(0, Math.floor((Date.now() - +new Date(p.date)) / DAY));
const bucket = (p: R) => { const u = umur(p); return u <= 30 ? '0-30' : u <= 60 ? '31-60' : u <= 90 ? '61-90' : '>90'; };
const status = (p: R) => (p.outstanding <= 0 ? 'Lunas' : iso(new Date(p.dueDate)) < T() ? 'Jatuh tempo' : 'Berjalan');
const VIA: [string, string][] = [['TUNAI', 'Tunai'], ['TRANSFER', 'Transfer Bank'], ['QRIS', 'QRIS']];
const viaL = (m: string) => VIA.find((v) => v[0] === m)?.[1] ?? m;
const waOpen = (name: string, phone: string | null, rows: R[]) => {
  const t = `Halo ${name}, kami dari 2M Sembako mengingatkan tagihan Anda sebesar ${rp(rows.reduce((a, r) => a + r.outstanding, 0))}:\n${rows.map((r) => `- ${r.invoiceNo} ${rp(r.outstanding)} (jatuh tempo ${dateID(r.dueDate)})`).join('\n')}\nTerima kasih.`;
  window.open(`https://wa.me/${(phone ?? '').replace(/\D/g, '').replace(/^0/, '62')}?text=${encodeURIComponent(t)}`, '_blank');
};
type PF = { mode: 'one' | 'mass'; ref?: string; cust: string; date: string; amount: string; via: string; note: string };
type MF = { id?: string; customerId: string; branchId: string; amount: string; date: string; dueDate: string };

export default function PiutangPage() {
  const { me } = useSession();
  const short = (id: string) => (me.branches.find((b) => b.id === id)?.name ?? '-').replace('2M Sembako - ', '');
  const [rows, setRows] = useState<R[]>([]);
  const [custs, setCusts] = useState<C[]>([]);
  const [cab, setCab] = useCab(); const [cust, setCust] = useState(''); const [st, setSt] = useState(''); const [ab, setAb] = useState(''); const [q, setQ] = useState('');
  const [view, setView] = useState<string | null>(null);
  const [pf, setPf] = useState<PF | null>(null);
  const [mf, setMf] = useState<MF | null>(null);
  const [ask, setAsk] = useState<null | { title: string; msg: string; ok: string; go: () => Promise<unknown>; done: string }>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(async () => setRows(await api<R[]>('/finance/receivables-inv')), []);
  useEffect(() => { void load(); void api<C[]>('/finance/customers').then(setCusts); }, [load]);
  const open = rows.filter((p) => p.outstanding > 0);
  const sum = (a: R[]) => a.reduce((s, p) => s + p.outstanding, 0);
  const shown = rows.filter((p) => (!cab || p.branchId === cab) && (!cust || p.customerId === cust) && (!ab || (p.outstanding > 0 && bucket(p) === ab)) && (st === '' ? p.outstanding > 0 : status(p) === st) && `${p.invoiceNo} ${p.customer}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const ym = T().slice(0, 7);
  const bulan = rows.reduce((a, p) => a + p.payments.filter((b) => iso(new Date(b.paidAt)).startsWith(ym)).reduce((s, b) => s + b.amount, 0), 0);
  const overdue = open.filter((p) => status(p) === 'Jatuh tempo');
  const cur = view ? rows.find((r) => r.ref === view) : undefined;
  const custOpen = (id: string) => sum(open.filter((p) => p.customerId === id));
  const payOne = (p: R) => { setErr(''); setPf({ mode: 'one', ref: p.ref, cust: p.customerId, date: T(), amount: String(p.outstanding), via: 'TUNAI', note: '' }); };
  const submitPay = async () => {
    if (!pf) return; setErr('');
    const max = pf.mode === 'one' ? rows.find((r) => r.ref === pf.ref)?.outstanding ?? 0 : custOpen(pf.cust);
    const j = Number(pf.amount);
    if (pf.date > T()) return setErr('Tanggal bayar tidak boleh di masa depan');
    if (!j || j > max) return setErr(`Jumlah harus 1 sampai ${rp(max)}`);
    try {
      const r = await api<{ invoices: number }>('/finance/receivables/pay-inv', { method: 'POST', json: { ...(pf.mode === 'one' ? { ref: pf.ref } : { customerId: pf.cust }), amount: j, paidAt: `${pf.date}T12:00:00`, method: pf.via, note: pf.note || undefined } });
      setMsg({ t: pf.mode === 'mass' ? `${rp(j)} dibagi ke ${r.invoices} invoice, dari yang tertua` : j >= max ? 'Invoice lunas' : `Pembayaran ${rp(j)} dicatat, sisa ${rp(max - j)}`, ok: true }); setPf(null); await load();
    } catch (e) { setErr((e as Error).message); }
  };
  const submitManual = async () => {
    if (!mf) return; setErr('');
    if (!mf.customerId || !Number(mf.amount)) return setErr('Pelanggan dan nilai wajib diisi');
    if (mf.dueDate < mf.date) return setErr('Jatuh tempo tidak boleh sebelum tanggal piutang');
    const body = { customerId: mf.customerId, branchId: mf.branchId, amount: Number(mf.amount), date: `${mf.date}T12:00:00`, dueDate: `${mf.dueDate}T12:00:00` };
    try { await api(mf.id ? `/finance/receivables/manual/${mf.id}` : '/finance/receivables/manual', { method: mf.id ? 'PATCH' : 'POST', json: body }); setMsg({ t: mf.id ? 'Piutang diperbarui' : 'Piutang ditambahkan', ok: true }); setMf(null); await load(); } catch (e) { setErr((e as Error).message); }
  };
  const newManual = (p?: R) => { setErr(''); setMf(p ? { id: p.ref.slice(4), customerId: p.customerId, branchId: p.branchId, amount: String(p.amount), date: iso(new Date(p.date)), dueDate: iso(new Date(p.dueDate)) } : { customerId: custs[0]?.id ?? '', branchId: me.homeBranchId ?? me.branches[0]?.id ?? '', amount: '', date: T(), dueDate: iso(new Date(Date.now() + 14 * DAY)) }); };
  const imp = async () => {
    const data = await pickCsv(); if (!data.length) return; let ok = 0, bad = 0;
    for (const r0 of data) {
      const r: Record<string, string> = { ...r0, tanggal: isoDate(r0.tanggal) || r0.tanggal || '', 'jatuh tempo': isoDate(r0['jatuh tempo']) || r0['jatuh tempo'] || '' };
      const c = custs.find((x) => x.name.toLowerCase() === (r.pelanggan ?? '').toLowerCase());
      const br = me.branches.find((x) => x.name.replace('2M Sembako - ', '').toLowerCase() === (r.cabang ?? '').toLowerCase() || x.code === r.cabang);
      const n = Number((r.nilai ?? '').replace(/\D/g, '')), paid = Number((r['sudah dibayar'] ?? '0').replace(/\D/g, ''));
      if (!c || !br || !n || paid > n || !/^\d{4}-\d{2}-\d{2}$/.test(r.tanggal ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(r['jatuh tempo'] ?? '')) { bad++; continue; }
      try {
        const m = await api<{ id: string }>('/finance/receivables/manual', { method: 'POST', json: { customerId: c.id, branchId: br.id, amount: n, date: `${r.tanggal}T12:00:00`, dueDate: `${r['jatuh tempo']}T12:00:00` } });
        if (paid) await api('/finance/receivables/pay-inv', { method: 'POST', json: { ref: `man:${m.id}`, amount: paid, paidAt: `${T()}T12:00:00`, method: 'TRANSFER', note: 'Migrasi' } });
        ok++;
      } catch { bad++; }
    }
    setMsg({ t: `${ok} piutang lama ditambahkan${bad ? `, ${bad} baris dilewati (pelanggan harus sudah ada di Data Konsumen, cek cabang & tanggal YYYY-MM-DD)` : ''}`, ok: true }); await load();
  };
  const massCusts = [...new Set(open.map((p) => p.customerId))];

  const pg = usePager(shown, 'piutang');
  return (
    <>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div><h1 className="h1">Data Piutang</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 780 }}>Tagihan pelanggan dari penjualan Piutang. Bisa dibayar sebagian, tiap pembayaran mencatat tanggal bayar dan tanggal dicatat. Pelanggan yang punya tagihan lewat jatuh tempo tidak bisa berutang lagi di kasir.</p></div>
        <div className="row">
          <button className="btn" onClick={() => { if (!massCusts.length) return setMsg({ t: 'Tidak ada piutang berjalan', ok: false }); setErr(''); setPf({ mode: 'mass', cust: massCusts[0], date: T(), amount: '', via: 'TUNAI', note: '' }); }}>Bayar massal</button>
          <button className="btn btn-blue withic" onClick={() => newManual()}><I n="plus" />Piutang lama</button>
        </div>
      </div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="cards5">
        <div className="mcard"><span>Total piutang</span><b>{rp(sum(open))}</b><span>{open.length} invoice · {massCusts.length} pelanggan</span></div>
        <div className="mcard"><span>Lewat jatuh tempo</span><b className={sum(overdue) ? 'minus' : ''}>{rp(sum(overdue))}</b><span>{overdue.length} invoice</span></div>
        <div className="mcard"><span>Dibayar bulan ini</span><b>{rp(bulan)}</b><span>semua cabang yang kamu akses</span></div>
      </div>
      <div className="aging">
        {([['', 'Semua', sum(open)], ...['0-30', '31-60', '61-90', '>90'].map((k) => [k, `Umur ${k} hari`, sum(open.filter((p) => bucket(p) === k))])] as [string, string, number][]).map(([k, l, v]) => <button key={k} aria-pressed={ab === k} onClick={() => setAb(k)}>{l}<b>{rp(v)}</b></button>)}
      </div>
      <div className="toolbar">
        {me.branches.length > 1 && <><label className="sr" htmlFor="pcab">Cabang</label><select className="sel" id="pcab" value={cab} onChange={(e) => setCab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}</select></>}
        <label className="sr" htmlFor="pcust">Pelanggan</label>
        <select className="sel" id="pcust" value={cust} onChange={(e) => setCust(e.target.value)}><option value="">Semua pelanggan</option>{custs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <label className="sr" htmlFor="pst">Status</label>
        <select className="sel" id="pst" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Belum lunas</option>{['Jatuh tempo', 'Berjalan', 'Lunas'].map((s) => <option key={s}>{s}</option>)}</select>
        <SearchBox value={q} onChange={setQ} placeholder="Cari invoice atau pelanggan" />
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => void imp()}><I n="upload" />Import</button>
        <button className="btn withic" onClick={() => exportCsv('data-piutang', ['Invoice', 'Pelanggan', 'Cabang', 'Tanggal', 'Jatuh tempo', 'Nilai', 'Dibayar', 'Sisa', 'Status', 'Tgl lunas'], shown.map((p) => [p.invoiceNo, p.customer, short(p.branchId), iso(new Date(p.date)), iso(new Date(p.dueDate)), p.amount, p.paid, p.outstanding, status(p), p.paidOffAt ? iso(new Date(p.paidOffAt)) : '']))}><I n="download" />Export Excel</button>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 980 }}>
        <thead><tr><th>Invoice</th><th>Pelanggan</th><th>Cabang</th><th>Tanggal</th><th>Jatuh tempo</th><th className="num">Nilai</th><th className="num">Dibayar</th><th className="num">Sisa</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
        <tbody>
          {pg.rows.map((p) => { const s = status(p); return (
            <tr key={p.ref}>
              <td className="nw"><b>{p.invoiceNo}</b>{p.manual && <><br /><span className="hint">saldo lama</span></>}</td>
              <td>{p.customer}</td><td>{short(p.branchId)}</td>
              <td className="nw">{dateID(p.date)}<br /><span className="hint">umur {umur(p)} hari</span></td>
              <td className="nw">{dateID(p.dueDate)}</td>
              <td className="num">{rp(p.amount)}</td><td className="num">{rp(p.paid)}</td><td className="num"><b>{rp(p.outstanding)}</b></td>
              <td><span className={`pill ${s === 'Lunas' ? 'st-off' : s === 'Jatuh tempo' ? 'st-red' : 'st-blue'}`}>{s}</span>{s === 'Lunas' && p.paidOffAt && <><br /><span className="hint">lunas {dateID(p.paidOffAt)}</span></>}</td>
              <td className="act">
                <Act label="Lihat" onClick={() => setView(p.ref)} />
                {p.outstanding > 0 && <><Act label="Bayar" onClick={() => payOne(p)} /><Act label="Tagih" onClick={() => waOpen(p.customer, p.phone, open.filter((x) => x.customerId === p.customerId))} /></>}
                {p.manual && !p.payments.length && <><Act label="Ubah" onClick={() => newManual(p)} /><Act label="Hapus" onClick={() => setAsk({ title: `Hapus piutang ${p.invoiceNo}?`, ok: 'Hapus', done: 'Piutang dihapus', msg: 'Saldo lama ini belum ada pembayaran, jadi aman dihapus. Piutang dari invoice kasir tidak bisa dihapus, hanya dibayar.', go: () => api(`/finance/receivables/manual/${p.ref.slice(4)}/delete`, { method: 'POST' }) })} /></>}
              </td>
            </tr>); })}
          {shown.length === 0 && <tr><td colSpan={10} className="muted" style={{ textAlign: 'center', padding: 36 }}>Tidak ada piutang.</td></tr>}
        </tbody></table></div>{pg.bar}</div>

      {cur && (
        <Drawer title={`Piutang ${cur.invoiceNo}`} onClose={() => setView(null)} footer={cur.outstanding > 0 ? <><button className="btn withic" onClick={() => waOpen(cur.customer, cur.phone, [cur])}><I n="send" />Tagih via WhatsApp</button><button className="btn btn-blue" style={{ marginLeft: 'auto' }} onClick={() => payOne(cur)}>Bayar</button></> : <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => setView(null)}>Tutup</button>}>
          <div className="kv"><div><span>Pelanggan</span>{cur.customer}</div><div><span>Cabang</span>{short(cur.branchId)}</div><div><span>Tanggal / jatuh tempo</span>{dateID(cur.date)} / {dateID(cur.dueDate)}</div><div><span>Nilai</span>{rp(cur.amount)}</div><div><span>Dibayar</span>{rp(cur.paid)}</div><div><span>Sisa</span><b>{rp(cur.outstanding)}</b></div></div>
          <h3 className="h3s">Riwayat pembayaran</h3>
          <div className="panel" style={{ padding: 0 }}><table className="tbl" style={{ minWidth: 0 }}><thead><tr><th>Tanggal bayar</th><th>Dicatat</th><th>Metode</th><th className="num">Jumlah</th><th className="act" /></tr></thead>
            <tbody>
              {cur.payments.map((b) => <tr key={`${b.id}-${b.amount}`}><td>{dateID(b.paidAt)}</td><td>{dateID(b.recordedAt)}<br /><span className="hint">{b.by}</span></td><td>{viaL(b.method)}{b.note && <><br /><span className="hint">{b.note}</span></>}</td><td className="num">{rp(b.amount)}</td>
                <td className="act"><Act label="Batalkan" onClick={() => setAsk({ title: `Batalkan pembayaran ${rp(b.amount)}?`, ok: 'Batalkan pembayaran', done: 'Pembayaran dibatalkan', msg: 'Pembayaran dihapus dari riwayat dan sisa piutang naik lagi. Kalau tunai dan shift masih terbuka, tambahkan koreksi di kas laci.', go: () => api(`/finance/receivables/payments/${b.id}/void`, { method: 'POST' }) })} /></td></tr>)}
              {cur.payments.length === 0 && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 20 }}>Belum ada pembayaran.</td></tr>}
            </tbody></table></div>
          {cur.outstanding <= 0 && cur.paidOffAt && <div className="warnbox" style={{ background: 'var(--success-50)', color: 'var(--success)' }}>Lunas pada {dateID(cur.paidOffAt)}. Poin (kalau program aktif) masuk saat ini.</div>}
        </Drawer>
      )}
      {pf && (
        <Modal title={pf.mode === 'mass' ? 'Bayar massal per pelanggan' : `Bayar ${rows.find((r) => r.ref === pf.ref)?.invoiceNo ?? ''}`} onClose={() => setPf(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setPf(null)}>Batal</button><button className="btn btn-blue" onClick={() => void submitPay()}>{pf.mode === 'mass' ? 'Bagi ke invoice tertua' : 'Catat pembayaran'}</button></>}>
          <div className="grid2">
            {pf.mode === 'mass' && <div className="fld" style={{ gridColumn: '1/-1' }}><label className="lbl" htmlFor="pp-c">Pelanggan</label><select className="inp" id="pp-c" value={pf.cust} onChange={(e) => setPf({ ...pf, cust: e.target.value })}>{massCusts.map((c) => <option key={c} value={c}>{open.find((p) => p.customerId === c)?.customer} · sisa {rp(custOpen(c))}</option>)}</select></div>}
            <div className="fld"><label className="lbl" htmlFor="pp-t">Tanggal bayar *</label><input className="inp" type="date" id="pp-t" max={T()} value={pf.date} onChange={(e) => setPf({ ...pf, date: e.target.value })} /><span className="hint">Tanggal uang diterima. Tanggal pencatatan otomatis hari ini.</span></div>
            <div className="fld"><label className="lbl" htmlFor="pp-j">Jumlah (Rp) *</label><input className="inp" id="pp-j" inputMode="numeric" value={pf.amount} onChange={(e) => setPf({ ...pf, amount: e.target.value.replace(/\D/g, '') })} /></div>
            <div className="fld"><label className="lbl" htmlFor="pp-v">Metode</label><select className="inp" id="pp-v" value={pf.via} onChange={(e) => setPf({ ...pf, via: e.target.value })}>{VIA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>{pf.via === 'TUNAI' && <span className="hint">Tunai masuk kas laci, butuh shift kamu yang terbuka di cabang itu.</span>}</div>
            <div className="fld"><label className="lbl" htmlFor="pp-r">Referensi / bukti</label><input className="inp" id="pp-r" value={pf.note} onChange={(e) => setPf({ ...pf, note: e.target.value })} /><span className="hint">Nomor transfer atau catatan bukti.</span></div>
          </div>
          {err && <span className="err">{err}</span>}
        </Modal>
      )}
      {mf && (
        <Modal title={mf.id ? 'Ubah piutang lama' : 'Tambah piutang lama'} onClose={() => setMf(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setMf(null)}>Batal</button><button className="btn btn-blue" onClick={() => void submitManual()}>Simpan</button></>}>
          <div className="grid2">
            <div className="fld"><label className="lbl" htmlFor="m-c">Pelanggan</label><select className="inp" id="m-c" value={mf.customerId} onChange={(e) => setMf({ ...mf, customerId: e.target.value })}>{custs.filter((c) => c.isActive || c.id === mf.customerId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div className="fld"><label className="lbl" htmlFor="m-b">Cabang</label><select className="inp" id="m-b" value={mf.branchId} onChange={(e) => setMf({ ...mf, branchId: e.target.value })}>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}</select></div>
            <div className="fld"><label className="lbl" htmlFor="m-n">Nilai (Rp) *</label><input className="inp" id="m-n" inputMode="numeric" value={mf.amount} onChange={(e) => setMf({ ...mf, amount: e.target.value.replace(/\D/g, '') })} /></div>
            <div className="fld"><label className="lbl" htmlFor="m-t">Tanggal piutang *</label><input className="inp" type="date" id="m-t" value={mf.date} onChange={(e) => setMf({ ...mf, date: e.target.value })} /></div>
            <div className="fld"><label className="lbl" htmlFor="m-d">Jatuh tempo *</label><input className="inp" type="date" id="m-d" value={mf.dueDate} onChange={(e) => setMf({ ...mf, dueDate: e.target.value })} /></div>
          </div>
          {err && <span className="err">{err}</span>}
        </Modal>
      )}
      {ask && (
        <Modal title={ask.title} width={460} onClose={() => setAsk(null)} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setAsk(null)}>Batal</button><button className="btn btn-danger" onClick={() => { const a = ask; setAsk(null); void a.go().then(() => { setMsg({ t: a.done, ok: true }); return load(); }).catch((e: Error) => setMsg({ t: e.message, ok: false })); }}>{ask.ok}</button></>}>
          <p className="muted" style={{ margin: 0 }}>{ask.msg}</p>
        </Modal>
      )}
    </>
  );
}
