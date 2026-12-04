'use client';
import { useCab } from '@/lib/branch-scope';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { IconPrint } from '@/components/icons';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';
import { Drawer, Modal, Msg } from '@/components/ui';

interface Row { id: string; branchId: string; terminal: string; cashier: string; status: 'OPEN' | 'CLOSED'; openedAt: string; closedAt: string | null; openingCash: number; omzet: number; trx: number; cashSales: number; expectedCash: number | null; countedCash: number | null; diff: number | null; reason: string | null; big: boolean; verified: boolean; verifiedBy: string | null; verifyNote: string | null; leftInDrawer: number | null; deposited: number | null }
interface Detail { expectedCash: number; flow: { openingCash: number; cashSales: number; cashIn: number; cashOut: number; deposit: number; cashRefunds: number }; moves: { createdAt: string; type: 'MASUK' | 'KELUAR' | 'SETOR'; note: string | null; amount: number }[]; perMethod: { method: string; amount: number }[] }

const hhmm = (s: string) => new Date(s).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const day = (s: string) => new Date(new Date(s).getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
const fmtD = (d: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${d}T00:00:00`));
const rpS = (n: number) => (n < 0 ? `−${rp(-n)}` : rp(n));
const MN: Record<string, string> = { TUNAI: 'Tunai', QRIS: 'QRIS', TRANSFER: 'Transfer', PIUTANG: 'Piutang' };

export default function LaporanShiftPage() {
  const { me } = useSession();
  const [d, setD] = useState<{ tolerance: number; rows: Row[] }>({ tolerance: 5000, rows: [] });
  const [cab, setCab] = useCab();
  const [st, setSt] = useState('');
  const [view, setView] = useState<{ r: Row; d: Detail } | null>(null);
  const [ver, setVer] = useState<Row | null>(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<{ tolerance: number; rows: Row[] }>(`/sales/shifts${cab ? `?branchId=${cab}` : ''}`).then(setD).catch((e: Error) => setMsg({ t: e.message, ok: false })), [cab]);
  useEffect(() => { void load(); }, [load]);
  const bname = (id: string) => me.branches.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const today = day(new Date().toISOString());
  const rows = d.rows.filter((s) => !st || (st === 'Buka' ? s.status === 'OPEN' : st === 'Tutup' ? s.status === 'CLOSED' : s.status === 'CLOSED' && !s.verified));
  const need = rows.filter((s) => s.status === 'CLOSED' && !s.verified);
  const tod = rows.filter((s) => day(s.openedAt) === today);
  const days = [...new Set(rows.map((s) => day(s.openedAt)))].sort().reverse();
  const open = async (r: Row) => { try { setView({ r, d: await api<Detail>(`/sales/shifts/${r.id}/detail`) }); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const verify = async () => { if (!ver) return; try { await api(`/sales/shifts/${ver.id}/verify`, { method: 'POST', json: { note } }); setMsg({ t: 'Shift terverifikasi', ok: true }); setVer(null); setNote(''); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const no = (r: Row) => `SHF-${hhmm(r.openedAt).replace('.', '')}-${r.id.slice(-4).toUpperCase()}`;

  return (
    <>
      <div><h1 className="h1">Laporan Shift</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 780 }}>Setiap shift kasir dari buka sampai tutup: kas awal, penjualan per metode, kas masuk/keluar, setor, hitung blind, dan selisih. Selisih di atas {rp(d.tolerance)} wajib diverifikasi Kepala Cabang.</p></div>
      <Msg text={msg.t} ok={msg.ok} />
      {need.length > 0 && <div className="banner" style={{ background: 'var(--accent-50)', color: 'var(--accent)' }}>{need.length} shift dengan selisih besar menunggu verifikasi</div>}
      <div className="cards5">
        <div className="mcard"><span>Shift aktif sekarang</span><b>{rows.filter((s) => s.status === 'OPEN').length}</b><span>{[...new Set(rows.filter((s) => s.status === 'OPEN').map((s) => bname(s.branchId)))].join(', ') || '-'}</span></div>
        <div className="mcard"><span>Total selisih hari ini</span><b className={tod.reduce((a, s) => a + (s.diff ?? 0), 0) < 0 ? 'minus' : ''}>{rpS(tod.reduce((a, s) => a + (s.diff ?? 0), 0))}</b><span>Semua shift tutup hari ini</span></div>
        <div className="mcard"><span>Penjualan hari ini</span><b>{rp(tod.reduce((a, s) => a + s.omzet, 0))}</b><span>{tod.length} shift</span></div>
      </div>
      <div className="toolbar">
        {me.branches.length > 1 && <><label className="sr" htmlFor="scab">Cabang</label><select className="sel" id="scab" value={cab} onChange={(e) => setCab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}</select></>}
        <label className="sr" htmlFor="sst">Status</label><select className="sel" id="sst" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Semua status</option>{['Buka', 'Tutup', 'Perlu verifikasi'].map((s) => <option key={s}>{s}</option>)}</select>
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => exportCsv('laporan-shift', ['Shift', 'Kasir', 'Cabang', 'Buka', 'Tutup', 'Kas awal', 'Penjualan', 'Tunai', 'Kas seharusnya', 'Dihitung', 'Selisih', 'Alasan', 'Verifikasi'], rows.map((s) => [no(s), s.cashier, bname(s.branchId), new Date(s.openedAt).toLocaleString('id-ID'), s.closedAt ? new Date(s.closedAt).toLocaleString('id-ID') : '', s.openingCash, s.omzet, s.cashSales, s.expectedCash ?? '', s.countedCash ?? '', s.diff ?? '', s.reason ?? '', s.verifiedBy ?? '']))}><I n="download" />Export Excel</button>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 1150 }}>
          <thead><tr><th>Shift</th><th>Kasir</th><th>Cabang</th><th>Buka – tutup</th><th className="num">Kas awal</th><th className="num">Penjualan</th><th className="num">Tunai</th><th className="num">Kas seharusnya</th><th className="num">Dihitung</th><th className="num">Selisih</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {days.map((dd) => { const rs = rows.filter((s) => day(s.openedAt) === dd); return [
              <tr className="dayrow" key={dd}><td colSpan={5}><b>{fmtD(dd)}</b> <span className="muted">· {rs.length} shift</span></td><td className="num"><b>{rp(rs.reduce((a, s) => a + s.omzet, 0))}</b></td><td className="num">{rp(rs.reduce((a, s) => a + s.cashSales, 0))}</td><td /><td /><td className="num"><b>{rpS(rs.reduce((a, s) => a + (s.diff ?? 0), 0))}</b></td><td colSpan={2} /></tr>,
              ...rs.map((s) => (
                <tr key={s.id}>
                  <td className="nw"><b>{no(s)}</b><br /><span className="hint">Terminal {s.terminal}</span></td><td>{s.cashier}</td><td>{bname(s.branchId)}</td>
                  <td className="nw">{hhmm(s.openedAt)} – {s.closedAt ? hhmm(s.closedAt) : <span className="pill st-on">berjalan</span>}</td>
                  <td className="num">{rp(s.openingCash)}</td>
                  <td className="num">{rp(s.omzet)}<br /><span className="hint">{s.trx} trx</span></td><td className="num">{rp(s.cashSales)}</td>
                  <td className="num">{s.status === 'CLOSED' ? rp(s.expectedCash ?? 0) : '-'}</td><td className="num">{s.status === 'CLOSED' ? rp(s.countedCash ?? 0) : '-'}</td>
                  <td className="num">{s.status === 'CLOSED' ? <b className={(s.diff ?? 0) < 0 ? 'minus' : (s.diff ?? 0) > 0 ? 'plus' : ''}>{(s.diff ?? 0) > 0 ? '+' : ''}{rpS(s.diff ?? 0)}</b> : '-'}</td>
                  <td>{s.status === 'OPEN' ? <span className="pill st-on">Buka</span> : s.verified ? <><span className="pill st-off">Tutup</span>{s.big && <><br /><span className="hint">terverifikasi{s.verifiedBy ? ` · ${s.verifiedBy}` : ''}</span></>}</> : <span className="pill st-red">Perlu verifikasi</span>}</td>
                  <td className="act"><Act label="Lihat" onClick={() => void open(s)} />{s.status === 'CLOSED' && !s.verified && <Act label="Setujui" onClick={() => { setVer(s); setNote(''); }} />}</td>
                </tr>
              )),
            ]; })}
            {rows.length === 0 && <tr><td colSpan={12} className="muted" style={{ textAlign: 'center', padding: 36 }}>Belum ada shift.</td></tr>}
          </tbody>
        </table>
      </div></div>

      {view && (
        <Drawer title={`${view.r.status === 'CLOSED' ? 'Laporan Z' : 'Laporan X'} · ${no(view.r)}`} onClose={() => setView(null)} footer={<><button className="btn withic" onClick={() => window.print()}><IconPrint />Cetak</button><button className="btn" style={{ marginLeft: 'auto' }} onClick={() => setView(null)}>Tutup</button></>}>
          <div className="receipt">
            <div style={{ textAlign: 'center' }}><b>2M SEMBAKO · {bname(view.r.branchId).toUpperCase()}</b><br />{view.r.status === 'CLOSED' ? 'LAPORAN Z (TUTUP SHIFT)' : 'LAPORAN X (TENGAH SHIFT)'}<br /><span className="hint">{view.r.cashier} · Terminal {view.r.terminal}<br />{new Date(view.r.openedAt).toLocaleString('id-ID')}{view.r.closedAt ? ` – ${hhmm(view.r.closedAt)}` : ''}</span></div><hr />
            {view.d.perMethod.map((m) => <div className="row between" key={m.method}><span>Penjualan {MN[m.method] ?? m.method}</span><span>{rp(m.amount)}</span></div>)}
            <div className="row between"><b>Total penjualan</b><b>{rp(view.r.omzet)}</b></div><hr />
            {([['Kas awal', view.d.flow.openingCash], ['Penjualan tunai', view.d.flow.cashSales], ['Kas masuk', view.d.flow.cashIn], ['Kas keluar', -view.d.flow.cashOut], ['Setor brankas', -view.d.flow.deposit], ['Refund retur tunai', -view.d.flow.cashRefunds]] as [string, number][]).map(([l, v]) => <div className="row between" key={l}><span>{l}</span><span>{v < 0 ? '−' : ''}{rp(Math.abs(v))}</span></div>)}
            <hr /><div className="row between"><b>Kas seharusnya</b><b>{rp(view.d.expectedCash)}</b></div>
            {view.r.status === 'CLOSED' && <>
              <div className="row between"><span>Kas dihitung</span><span>{rp(view.r.countedCash ?? 0)}</span></div>
              <div className="row between"><b>Selisih</b><b>{(view.r.diff ?? 0) > 0 ? '+' : ''}{rpS(view.r.diff ?? 0)}</b></div>
              {view.r.reason && <div className="hint">Alasan: {view.r.reason}</div>}
              <hr /><div className="row between"><span>Ditinggal di laci</span><span>{rp(view.r.leftInDrawer ?? 0)}</span></div><div className="row between"><span>Setor akhir</span><span>{rp(view.r.deposited ?? 0)}</span></div>
              {view.r.verifiedBy && <div className="hint">Verifikasi: {view.r.verifiedBy}{view.r.verifyNote ? ` · ${view.r.verifyNote}` : ''}</div>}
            </>}
          </div>
          {view.d.moves.length > 0 && <><h3 className="h3s">Mutasi kas</h3><div className="panel" style={{ padding: 0 }}><table className="tbl" style={{ minWidth: 0 }}><tbody>{view.d.moves.map((m, i) => <tr key={i}><td>{hhmm(m.createdAt)}</td><td>{{ MASUK: 'Kas masuk', KELUAR: 'Kas keluar', SETOR: 'Setor brankas' }[m.type]}</td><td>{m.note ?? '-'}</td><td className="num">{rp(m.amount)}</td></tr>)}</tbody></table></div></>}
        </Drawer>
      )}
      {ver && (
        <Modal title={`Verifikasi selisih ${rpS(ver.diff ?? 0)}?`} onClose={() => setVer(null)} footer={<><button className="btn" onClick={() => setVer(null)}>Batal</button><button className="btn btn-blue" onClick={() => void verify()}>Verifikasi</button></>}>
          <p style={{ margin: 0 }}>{ver.cashier} · {no(ver)}. Alasan kasir: {ver.reason || '-'}</p>
          <div className="fld"><label className="lbl" htmlFor="vn">Catatan verifikasi</label><input id="vn" className="inp" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </Modal>
      )}
    </>
  );
}
