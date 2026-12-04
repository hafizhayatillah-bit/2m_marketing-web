'use client';
import { usePager } from '@/components/pager';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { rp } from '@/lib/fmt';
import { n0 } from '@/lib/stock';
import { useSession } from '@/lib/session';
import { Drawer, Modal, Msg } from '@/components/ui';
import { TransferDrawer, type TrfDraft } from '@/components/transfer-drawer';

interface Line { id: string; productId: string; qty: number; receivedQty: number; name: string; baseUnit: string; modal: number }
interface Trf { id: string; number: string; fromBranchId: string; toBranchId: string; status: 'DIAJUKAN' | 'DISETUJUI' | 'DIKIRIM' | 'DITERIMA' | 'DITOLAK' | 'DIBATALKAN'; note: string | null; rejectReason: string | null; createdAt: string; createdBy: string; lines: Line[] }
const ST: Record<Trf['status'], [string, string]> = { DIAJUKAN: ['Menunggu persetujuan', 'st-arc'], DISETUJUI: ['Dikirim', 'st-arc'], DIKIRIM: ['Dikirim', 'st-arc'], DITERIMA: ['Diterima', 'st-on'], DITOLAK: ['Ditolak', 'st-off'], DIBATALKAN: ['Dibatalkan', 'st-off'] };

export default function TransferPage() {
  const { me } = useSession();
  const sa = me.role === 'SUPERADMIN';
  const [list, setList] = useState<Trf[]>([]);
  const [brs, setBrs] = useState<{ id: string; name: string }[]>(me.branches);
  const [draft, setDraft] = useState<TrfDraft | null>(null);
  const [recv, setRecv] = useState<{ t: Trf; q: Record<string, string> } | null>(null);
  const [rej, setRej] = useState<Trf | null>(null);
  const [why, setWhy] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<Trf[]>('/stock-flow/transfers').then(setList).catch((e: Error) => setMsg({ t: e.message, ok: false })), []);
  useEffect(() => { void load(); void api<{ id: string; name: string }[]>('/branches').then((b) => b.length && setBrs(b)).catch(() => undefined); }, [load]);
  const bn = (id: string) => brs.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const mine = (id: string) => sa || me.branches.some((b) => b.id === id);
  const run = async (fn: () => Promise<unknown>, t: string) => { try { await fn(); setMsg({ t, ok: true }); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const home = me.homeBranchId ?? me.branches[0]?.id ?? '';
  const pg = usePager(list, 'transfer');
  return (
    <>
      <div className="row between"><div><h1 className="h1">Transfer Stok</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 720 }}>Pindah stok antar cabang. Alur: diajukan → disetujui Superadmin (stok asal berkurang) → diterima cabang tujuan (stok tujuan bertambah).</p></div>
        <button className="btn btn-blue withic" onClick={() => setDraft({ from: brs.find((b) => b.id !== home)?.id ?? '', to: home, rows: [{ productId: '', qty: 1, u: 0 }] })}><I n="plus" />Transfer baru</button></div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 900 }}>
          <thead><tr><th>Nomor</th><th>Dari → Ke</th><th>Barang</th><th className="num">Nilai</th><th>Dibuat</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((t) => (
              <tr key={t.id}>
                <td><b>{t.number}</b>{t.note && <><br /><span className="hint">{t.note}</span></>}</td>
                <td>{bn(t.fromBranchId)} → <b>{bn(t.toBranchId)}</b></td>
                <td>{t.lines.map((l) => <div key={l.id}>{l.name} <b>{n0(l.qty)} {l.baseUnit.toLowerCase()}</b>{t.status === 'DITERIMA' && l.receivedQty !== l.qty && <span className="flag up"> diterima {n0(l.receivedQty)}</span>}</div>)}</td>
                <td className="num">{rp(t.lines.reduce((a, l) => a + l.qty * l.modal, 0))}</td>
                <td>{new Date(t.createdAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}<br /><span className="hint">{t.createdBy}</span></td>
                <td><span className={`pill ${ST[t.status][1]}`}>{ST[t.status][0]}</span>{t.rejectReason && <><br /><span className="hint">{t.rejectReason}</span></>}</td>
                <td className="act">
                  {t.status === 'DIAJUKAN' && sa && <><Act label="Setujui" onClick={() => void run(() => api(`/stock-flow/transfers/${t.id}/approve`, { method: 'POST' }), `${t.number} disetujui, stok asal berkurang`)} /><Act label="Tolak" style={{ color: 'var(--accent)' }} onClick={() => { setRej(t); setWhy(''); }} /></>}
                  {['DIKIRIM', 'DISETUJUI'].includes(t.status) && mine(t.toBranchId) && <Act label="Terima barang" onClick={() => setRecv({ t, q: Object.fromEntries(t.lines.map((l) => [l.id, String(l.qty)])) })} />}
                  {t.status === 'DIAJUKAN' && mine(t.toBranchId) && <><button className="linkbtn" onClick={() => setDraft({ id: t.id, from: t.fromBranchId, to: t.toBranchId, note: t.note ?? '', rows: t.lines.map((l) => ({ productId: l.productId, qty: l.qty, u: 0 })) })}>Ubah</button><Act label="Hapus" onClick={() => window.confirm(`Hapus ${t.number}?`) && void run(() => api(`/stock-flow/transfers/${t.id}/cancel`, { method: 'POST' }), `${t.number} dihapus`)} /></>}
                </td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 36 }}>Belum ada transfer.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}</div>
      {draft && <TransferDrawer draft={draft} onClose={() => setDraft(null)} onDone={(m) => { setDraft(null); setMsg({ t: m, ok: true }); void load(); }} />}
      {recv && (
        <Drawer title={`Terima barang · ${recv.t.number}`} onClose={() => setRecv(null)} footer={<><button className="btn" onClick={() => setRecv(null)}>Batal</button><button className="btn btn-blue" onClick={() => void run(async () => { await api(`/stock-flow/transfers/${recv.t.id}/receive`, { method: 'POST', json: { items: recv.t.lines.map((l) => ({ lineId: l.id, qty: Number(recv.q[l.id]) || 0 })) } }); setRecv(null); }, 'Barang diterima, stok tujuan bertambah')}>Terima</button></>}>
          <p className="muted" style={{ margin: 0 }}>{bn(recv.t.fromBranchId)} → {bn(recv.t.toBranchId)}. Isi jumlah yang benar-benar diterima; kekurangan dicatat sebagai susut (Stok Tidak Layak Jual).</p>
          <div className="panel" style={{ padding: 0 }}><table className="tbl pricegrid" style={{ minWidth: 0 }}><thead><tr><th>Produk</th><th className="num">Dikirim</th><th className="num">Diterima</th></tr></thead>
            <tbody>{recv.t.lines.map((l) => <tr key={l.id}><td><b>{l.name}</b></td><td className="num">{n0(l.qty)} {l.baseUnit.toLowerCase()}</td><td className="num"><input className="cellinp" inputMode="numeric" value={recv.q[l.id] ?? ''} onChange={(e) => setRecv({ ...recv, q: { ...recv.q, [l.id]: e.target.value.replace(/\D/g, '') } })} /></td></tr>)}</tbody></table></div>
        </Drawer>
      )}
      {rej && (
        <Modal title={`Tolak ${rej.number}?`} onClose={() => setRej(null)} footer={<><button className="btn" onClick={() => setRej(null)}>Batal</button><button className="btn btn-red" onClick={() => void run(async () => { await api(`/stock-flow/transfers/${rej.id}/reject`, { method: 'POST', json: { reason: why } }); setRej(null); }, `${rej.number} ditolak`)}>Tolak</button></>}>
          <div className="fld"><label className="lbl" htmlFor="tr-w">Alasan *</label><input id="tr-w" className="inp" value={why} onChange={(e) => setWhy(e.target.value)} /></div>
        </Modal>
      )}
    </>
  );
}
