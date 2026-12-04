'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { rp } from '@/lib/fmt';
import { fmtQty, n0, type StockRow } from '@/lib/stock';
import { useSession } from '@/lib/session';
import { Drawer, Msg, SearchBox } from '@/components/ui';

type St = 'DRAFT' | 'DIAJUKAN' | 'DISETUJUI' | 'DITOLAK' | 'DIBATALKAN' | 'SELESAI';
interface Line { id: string; productId: string; name: string; code: string; unitName: string; conversion: number; qty: number; unitCost: number; sellPrice: number; receivedQty: number; note: string | null }
interface Po { id: string; number: string; branchId: string; supplierId: string | null; fromBranchId: string | null; fromBranchName: string | null; supplier: { name: string; phone: string | null; address: string | null } | null; status: St; dueDays: number; poDate: string | null; expectedAt: string | null; contact: string | null; address: string | null; note: string | null; rejectReason: string | null; createdAt: string; createdBy: string; log: { t: string; by: string; what: string }[]; lines: Line[]; payable: { total: number; paid: number; status: string } | null; urm?: { productId: string; oldCost: number; newCost: number; amount: number }[] }
interface Sup { id: string; name: string; phone: string | null; address: string | null; isActive: boolean }
interface FLine { productId: string; u: number; q: string; biaya: string; jual: string; cat: string }
interface Form { id?: string; status?: St; reject?: string | null; branchId: string; supplierId: string; contact: string; address: string; poDate: string; expectedAt: string; dueDays: string; note: string; items: FLine[]; qsup?: { name: string; phone: string } }
const PILL: Record<St, [string, string]> = { DRAFT: ['Draft', 'st-off'], DIAJUKAN: ['Menunggu persetujuan', 'st-arc'], DISETUJUI: ['Disetujui', 'st-blue'], DITOLAK: ['Ditolak', 'st-red'], DIBATALKAN: ['Dibatalkan', 'st-off'], SELESAI: ['Diterima', 'st-on'] };
const today = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const addD = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const fmtD = (d: string | null) => (d ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d)) : '-');
const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
const poTotal = (p: Po) => p.lines.reduce((a, l) => a + l.qty * l.unitCost, 0);
const recvTotal = (p: Po) => p.lines.reduce((a, l) => a + l.receivedQty * l.unitCost, 0);

export default function PoPage() {
  const { me } = useSession();
  const sa = me.role === 'SUPERADMIN';
  const [list, setList] = useState<Po[]>([]);
  const [sups, setSups] = useState<Sup[]>([]);
  const [tab, setTab] = useState('semua');
  const [q, setQ] = useState('');
  const [pcab, setPcab] = useCab();
  const [form, setForm] = useState<Form | null>(null);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [view, setView] = useState<{ po: Po; recv?: Record<string, string>; rej?: string } | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<Po[]>('/purchase/orders').then(setList).catch((e: Error) => setMsg({ t: e.message, ok: false })), []);
  const loadSups = () => api<Sup[]>('/master/suppliers').then(setSups).catch(() => undefined);
  useEffect(() => { void load(); void loadSups(); }, [load]);
  useEffect(() => { if (form?.branchId) api<StockRow[]>(`/stock?branchId=${form.branchId}&q=`).then(setStock).catch(() => setStock([])); }, [form?.branchId]);
  const bn = (id: string) => me.branches.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const own = (p: Po) => sa || me.branches.some((b) => b.id === p.branchId);
  const TABS: [string, string, (p: Po) => boolean][] = [['semua', 'Semua', () => true], ['persetujuan', 'Perlu persetujuan', (p) => p.status === 'DIAJUKAN'], ['barang', 'Menunggu barang', (p) => p.status === 'DISETUJUI'], ['draft', 'Draft & ditolak', (p) => ['DRAFT', 'DITOLAK'].includes(p.status)], ['selesai', 'Selesai', (p) => ['SELESAI', 'DIBATALKAN'].includes(p.status)]];
  const tf = TABS.find((t) => t[0] === tab)![2];
  const rows = list.filter((p) => tf(p) && (!pcab || p.branchId === pcab) && (!q || `${p.number} ${p.supplier?.name ?? p.fromBranchName ?? ''} ${p.lines.map((l) => l.name).join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  const nWait = list.filter((p) => p.status === 'DIAJUKAN');
  const ym = today().slice(0, 7);
  const bulan = list.filter((p) => (p.poDate ?? p.createdAt).slice(0, 7) === ym && ['DISETUJUI', 'SELESAI'].includes(p.status));
  const next = (p: Po) => (p.status === 'DIAJUKAN' && sa ? 'Periksa' : p.status === 'DISETUJUI' && own(p) ? 'Rilis stok' : '');
  const run = async (fn: () => Promise<unknown>, t: string) => { try { await fn(); setMsg({ t, ok: true }); void load(); return true; } catch (e) { setErr((e as Error).message); setMsg({ t: (e as Error).message, ok: false }); return false; } };
  const openView = async (id: string, recv = false) => { try { const po = await api<Po>(`/purchase/orders/${id}`); setErr(''); setView({ po, recv: recv ? Object.fromEntries(po.lines.map((l) => [l.id, String(l.qty - l.receivedQty)])) : undefined }); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const blank = (): Form => ({ branchId: me.homeBranchId ?? me.branches[0]?.id ?? '', supplierId: '', contact: '', address: '', poDate: today(), expectedAt: addD(today(), 3), dueDays: '30', note: '', items: [{ productId: '', u: 0, q: '1', biaya: '', jual: '', cat: '' }] });
  const toForm = (p: Po): Form => ({ id: p.id, status: p.status, reject: p.rejectReason, branchId: p.branchId, supplierId: p.supplierId ?? '', contact: p.contact ?? '', address: p.address ?? '', poDate: (p.poDate ?? p.createdAt).slice(0, 10), expectedAt: (p.expectedAt ?? p.createdAt).slice(0, 10), dueDays: String(p.dueDays), note: p.note ?? '', items: p.lines.map((l) => ({ productId: l.productId, u: 0, q: String(l.qty), biaya: String(l.unitCost), jual: String(l.sellPrice), cat: l.note ?? '', unitName: l.unitName } as FLine & { unitName: string })) });

  const pg = usePager(rows, 'PO');
  return (
    <>
      <div className="row between"><div><h1 className="h1">Pemesanan Barang (PO)</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 760 }}>Kepala Cabang membuat PO → Superadmin menyetujui → Kepala Cabang merilis stok saat barang datang → hutang tercatat di Data Utang sesuai jumlah yang benar-benar diterima.</p></div>
        <button className="btn btn-blue withic" onClick={() => { setErr(''); setForm(blank()); }}><I n="plus" />Buat PO</button></div>
      <Msg text={msg.t} ok={msg.ok} />
      {sa && nWait.length > 0 && <div className="banner">{nWait.length} PO menunggu persetujuan Anda<button className="btn btn-sm btn-blue" onClick={() => setTab('persetujuan')}>Buka antrean</button></div>}
      <div className="cards5">
        <div className="mcard"><span>Menunggu persetujuan</span><b style={{ color: 'var(--warning)' }}>{nWait.length}</b><span>{rp(nWait.reduce((a, p) => a + poTotal(p), 0))}</span></div>
        <div className="mcard"><span>Menunggu barang</span><b style={{ color: 'var(--brand)' }}>{list.filter((p) => p.status === 'DISETUJUI').length}</b><span>Stok belum masuk, belum jadi hutang</span></div>
        <div className="mcard"><span>Draft &amp; ditolak</span><b>{list.filter((p) => ['DRAFT', 'DITOLAK'].includes(p.status)).length}</b><span>Bisa diedit lalu diajukan</span></div>
        <div className="mcard"><span>Pembelian bulan ini</span><b>{rp(bulan.reduce((a, p) => a + (p.status === 'SELESAI' ? recvTotal(p) : poTotal(p)), 0))}</b><span>{bulan.length} PO disetujui/diterima</span></div>
      </div>
      <div className="toolbar">
        <div className="segs" role="group" aria-label="Status PO">{TABS.map(([k, l, f]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}{k !== 'semua' ? ` (${list.filter(f).length})` : ''}</button>)}</div>
        <SearchBox value={q} onChange={setQ} placeholder="No. PO, supplier, produk…" />
        {me.branches.length > 1 && <select className="sel" aria-label="Cabang" value={pcab} onChange={(e) => setPcab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((b) => <option key={b.id} value={b.id}>{bn(b.id)}</option>)}</select>}
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => exportCsv('daftar-po', ['No. PO', 'Tanggal', 'Cabang', 'Supplier', 'Barang', 'Total', 'Status'], rows.map((p) => [p.number, fmtD(p.poDate ?? p.createdAt), bn(p.branchId), p.supplier?.name ?? p.fromBranchName ?? '', p.lines.map((l) => `${l.name} ${l.qty} ${l.unitName}`).join('; '), p.status === 'SELESAI' ? recvTotal(p) : poTotal(p), PILL[p.status][0]]))}><I n="download" />Export Excel</button>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 980 }}>
          <thead><tr><th>No. PO</th><th>Tanggal</th><th>Cabang</th><th>Supplier</th><th>Barang</th><th className="num">Total</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((p) => (
              <tr key={p.id}>
                <td className="nw"><b>{p.number}</b>{p.fromBranchId && <><br /><span className="pill st-blue" style={{ marginTop: 3 }}>Antar cabang</span></>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtD(p.poDate ?? p.createdAt)}</td><td>{bn(p.branchId)}</td><td>{p.supplier?.name ?? (p.fromBranchName ? p.fromBranchName.replace('2M Sembako - ', 'Cabang ') : '-')}</td>
                <td style={{ fontSize: 12.5 }}>{p.lines.map((l) => <div key={l.id}>{l.name} · {n0(l.qty)} {l.unitName.toLowerCase()}</div>)}</td>
                <td className="num"><b>{rp(p.status === 'SELESAI' ? recvTotal(p) : poTotal(p))}</b>{p.status === 'SELESAI' && recvTotal(p) !== poTotal(p) && <><br /><span className="hint" style={{ textDecoration: 'line-through' }}>{rp(poTotal(p))}</span></>}</td>
                <td><span className={`pill ${PILL[p.status][1]}`}>{PILL[p.status][0]}</span></td>
                <td className="act">
                  {next(p) && <Act label={next(p)} onClick={() => void openView(p.id, next(p) === 'Rilis stok')} />}
                  <Act label="Lihat" onClick={() => void openView(p.id)} />
                  {['DRAFT', 'DITOLAK'].includes(p.status) && own(p) && <Act label="Ubah" onClick={() => { setErr(''); setForm(toForm(p)); }} />}
                  {p.status === 'DIAJUKAN' && !sa && own(p) && <Act label="Tarik kembali" onClick={() => void run(() => api(`/purchase/orders/${p.id}/withdraw`, { method: 'POST' }), `${p.number} ditarik kembali ke draft`)} />}
                  {p.status === 'DRAFT' && own(p) && <Act label="Hapus" onClick={() => window.confirm(`Hapus draft ${p.number}?`) && void run(() => api(`/purchase/orders/${p.id}/delete`, { method: 'POST' }), `${p.number} dihapus`)} />}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 40 }}>Tidak ada PO di sini.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}<div className="tblfoot"><span>{rows.length} PO</span><span>Format nomor: PO-[kode cabang]-[tahun bulan]-[urut]</span></div></div>

      {form && <PoForm f={form} setF={setForm} sups={sups} stock={stock} sa={sa} err={err} branches={me.branches} bn={bn} onClose={() => setForm(null)}
        onQuickSup={async (name, phone) => { try { const s = await api<Sup>('/master/suppliers', { method: 'POST', json: { name, phone: phone || undefined } }); await loadSups(); setForm({ ...form, supplierId: s.id, contact: s.phone ?? '', qsup: undefined }); } catch (e) { setErr((e as Error).message); } }}
        onSave={async (submit) => {
          setErr('');
          if (!form.supplierId) return setErr('Pilih supplier');
          const lines = form.items.filter((i) => i.productId).map((i) => { const p = stock.find((x) => x.id === i.productId)!; return { productId: i.productId, unitName: p.units[i.u]?.unitName ?? p.baseUnit, qty: num(i.q), unitCost: num(i.biaya),  note: i.cat || undefined }; });
          if (!lines.length || lines.some((l) => l.qty <= 0)) return setErr('Isi minimal satu item dengan kuantitas');
          if (submit && lines.reduce((a, l) => a + l.qty * l.unitCost, 0) <= 0) return setErr('PO total Rp0 tidak bisa diajukan');
          const body = { branchId: form.branchId, supplierId: form.supplierId, dueDays: num(form.dueDays), note: form.note || undefined, poDate: form.poDate, expectedAt: form.expectedAt, contact: form.contact || undefined, address: form.address || undefined, lines };
          await run(async () => {
            const p = form.id ? await api<{ id: string }>(`/purchase/orders/${form.id}`, { method: 'PATCH', json: body }) : await api<{ id: string }>('/purchase/orders', { method: 'POST', json: body });
            if (submit) { await api(`/purchase/orders/${p.id}/submit`, { method: 'POST' }); if (sa) await api(`/purchase/orders/${p.id}/approve`, { method: 'POST' }); }
            setForm(null);
          }, submit ? (sa ? 'PO disimpan & disetujui' : 'PO diajukan ke Superadmin') : 'Draft disimpan');
        }} />}

      {view && (() => { const po = view.po, recv = !!view.recv, hasR = recv || po.lines.some((l) => l.receivedQty > 0); const flag = (l: Line) => { const s = stock.find((x) => x.id === l.productId); const m = (s?.modal ?? 0) * l.conversion; return l.unitCost >= l.sellPrice && l.sellPrice ? ['up', 'Biaya ≥ harga jual'] : m && Math.abs(l.unitCost - m) / m > 0.1 ? [l.unitCost > m ? 'up' : '', `${l.unitCost > m ? 'Naik' : 'Turun'} ${Math.round((Math.abs(l.unitCost - m) / m) * 100)}% dari modal`] : null; };
        const rv = (l: Line) => (recv ? num(view.recv![l.id] ?? '0') : l.receivedQty);
        return (
          <Drawer wide title={`${recv ? 'Rilis stok · ' : ''}${po.number}`} onClose={() => setView(null)}
            footer={recv ? <><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setView({ po })}>Kembali</button><button className="btn btn-blue" onClick={() => void run(async () => { await api(`/purchase/orders/${po.id}/receive`, { method: 'POST', json: { items: po.lines.map((l) => ({ lineId: l.id, qty: rv(l) })), closeShort: true } }); setView(null); }, `${po.number}: stok dirilis`)}>Rilis stok</button></>
              : <><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setView(null)}>Tutup</button>
                {po.status === 'DIAJUKAN' && sa && <><button className="btn" onClick={() => setView({ ...view, rej: '' })}>Tolak</button><button className="btn btn-blue" onClick={() => void run(async () => { if (poTotal(po) <= 0) throw new Error('PO total Rp0 tidak bisa disetujui'); await api(`/purchase/orders/${po.id}/approve`, { method: 'POST' }); setView(null); }, `${po.number} disetujui · hutang dicatat saat stok dirilis`)}>Setujui</button></>}
                {['DRAFT', 'DITOLAK'].includes(po.status) && own(po) && <>{po.status === 'DRAFT' && <button className="btn" style={{ color: 'var(--accent)' }} onClick={() => window.confirm('Hapus draft ini?') && void run(async () => { await api(`/purchase/orders/${po.id}/delete`, { method: 'POST' }); setView(null); }, 'Draft dihapus')}>Hapus draft</button>}<button className="btn btn-blue" onClick={() => { setView(null); setForm(toForm(po)); }}>{po.status === 'DRAFT' ? 'Edit / ajukan' : 'Revisi'}</button></>}
                {po.status === 'DISETUJUI' && sa && <button className="btn" style={{ color: 'var(--accent)' }} onClick={() => window.confirm(`Batalkan ${po.number}? Hanya bisa bila belum ada stok dirilis.`) && void run(async () => { await api(`/purchase/orders/${po.id}/cancel`, { method: 'POST' }); setView(null); }, `${po.number} dibatalkan`)}>Batalkan PO</button>}
                {po.status === 'DISETUJUI' && own(po) && <button className="btn btn-blue" onClick={() => void openView(po.id, true)}>Rilis stok (barang datang)</button>}
                {po.status === 'SELESAI' && <button className="btn" onClick={() => { const f = toForm(po); setView(null); setForm({ ...f, id: undefined, status: undefined, reject: undefined, poDate: today(), expectedAt: addD(today(), 3) }); }}>Pesan lagi</button>}</>}>
            <div className="row" style={{ gap: 8 }}><span className={`pill ${PILL[po.status][1]}`}>{PILL[po.status][0]}</span></div>
            {po.status === 'DITOLAK' && <div className="warnbox" style={{ background: 'var(--accent-50)', color: 'var(--accent)' }}>Ditolak: {po.rejectReason}</div>}
            {recv ? <p className="muted" style={{ margin: 0 }}>Isi jumlah yang <b>benar-benar datang</b>. Stok {bn(po.branchId)} bertambah, harga modal ikut biaya PO ini, dan URM dicatat. Hutang ke supplier otomatis tercatat di Data Utang sesuai jumlah yang diterima.</p> : (
              <div className="kv"><div><span>Cabang</span><b>{bn(po.branchId)}</b></div><div><span>Supplier</span><b>{po.supplier?.name ?? po.fromBranchName ?? '-'}</b>{po.contact}</div><div><span>Tanggal PO</span>{fmtD(po.poDate ?? po.createdAt)}</div>
                <div><span>Pengiriman diharapkan</span>{fmtD(po.expectedAt)}</div><div><span>Syarat pembayaran</span>{po.dueDays} hari · jatuh tempo {fmtD(addD((po.poDate ?? po.createdAt).slice(0, 10), po.dueDays))}</div><div><span>Alamat</span>{po.address || '-'}</div>
                {po.note && <div style={{ gridColumn: '1/-1' }}><span>Catatan</span>{po.note}</div>}</div>
            )}
            <div className="scroll panel" style={{ padding: 0 }}><table className="tbl pricegrid" style={{ minWidth: hasR ? 860 : 700 }}>
              <thead><tr><th>Produk</th><th>Satuan</th><th className="num">Dipesan</th>{hasR && <th className="num">Diterima</th>}<th className="num">Biaya satuan</th><th className="num">Harga Jual</th><th className="num">Total</th>{hasR && !recv && <th>Modal &amp; URM</th>}</tr></thead>
              <tbody>{po.lines.map((l) => { const fl = po.status === 'DIAJUKAN' ? flag(l) : null; const u = po.urm?.find((x) => x.productId === l.productId); return (
                <tr key={l.id}><td><b>{l.name}</b>{l.note && <><br /><span className="hint">{l.note}</span></>}</td><td>{l.unitName}</td><td className="num">{n0(l.qty)}</td>
                  {hasR && <td className="num">{recv ? <input className="cellinp" inputMode="numeric" aria-label={`Diterima ${l.name}`} value={view.recv![l.id] ?? ''} onChange={(e) => setView({ ...view, recv: { ...view.recv!, [l.id]: e.target.value.replace(/\D/g, '') } })} /> : l.receivedQty < l.qty ? <b style={{ color: 'var(--accent)' }}>{n0(l.receivedQty)}</b> : n0(l.receivedQty)}</td>}
                  <td className="num">{rp(l.unitCost)}{fl && <><br /><span className={`flag ${fl[0]}`}>{fl[1]}</span></>}</td><td className="num">{rp(l.sellPrice)}</td>
                  <td className="num"><b>{rp((hasR ? rv(l) : l.qty) * l.unitCost)}</b></td>
                  {hasR && !recv && <td style={{ fontSize: 12.5 }}>{u ? <>{rp(u.oldCost)} → <b>{rp(u.newCost)}</b><br /><span className={u.amount >= 0 ? 'plus' : 'minus'}>URM {u.amount >= 0 ? '+' : ''}{rp(u.amount)}</span></> : '-'}</td>}
                </tr>
              ); })}</tbody>
            </table></div>
            {recv ? <div className="preview-box"><div className="row between"><span>Total dipesan</span><b>{rp(poTotal(po))}</b></div><div className="row between"><span>Total diterima (masuk hutang)</span><b>{rp(po.lines.reduce((a, l) => a + rv(l) * l.unitCost, 0))}</b></div></div> : <>
              <div className="totalbar"><span>{po.status === 'SELESAI' && recvTotal(po) !== poTotal(po) ? `Total dipesan ${rp(poTotal(po))} · total diterima` : 'Total'}</span><b>{rp(po.status === 'SELESAI' ? recvTotal(po) : poTotal(po))}</b></div>
              {po.payable && <div className="preview-box"><div className="row between"><span>Hutang</span><b>{rp(po.payable.total)} · {({ BELUM: 'Belum dibayar', SEBAGIAN: 'Sebagian', LUNAS: 'Lunas' } as Record<string, string>)[po.payable.status] ?? po.payable.status}</b></div><div className="row between"><span>Sisa</span><b>{rp(po.payable.total - po.payable.paid)}</b></div><a className="linkbtn" href="/admin/utang" style={{ alignSelf: 'flex-start', padding: 0 }}>Buka di Data Utang →</a></div>}
              {view.rej !== undefined && <div className="fld"><label className="lbl" htmlFor="rj">Alasan penolakan *</label><textarea className="inp" id="rj" placeholder="Contoh: harga terlalu tinggi, pakai supplier lain" value={view.rej} onChange={(e) => setView({ ...view, rej: e.target.value })} /><div className="row"><button className="btn btn-red" onClick={() => void run(async () => { await api(`/purchase/orders/${po.id}/reject`, { method: 'POST', json: { reason: view.rej } }); setView(null); }, `${po.number} ditolak`)}>Tolak PO</button><button className="btn" onClick={() => setView({ po })}>Batal</button></div></div>}
              <h3 className="h3s">Riwayat</h3>
              <ul className="tl">{(po.log ?? []).map((l, i) => <li key={i}><time>{new Date(l.t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {l.by}</time>{l.what}</li>)}</ul>
            </>}
            {err && <span className="err">{err}</span>}
          </Drawer>
        ); })()}
    </>
  );
}

const jl = (x: StockRow, u: number) => x.units[u]?.price ?? x.retail * (x.units[u]?.conversion ?? 1);

function PoForm({ f, setF, sups, stock, sa, err, branches, bn, onClose, onSave, onQuickSup }: { f: Form; setF: (f: Form) => void; sups: Sup[]; stock: StockRow[]; sa: boolean; err: string; branches: { id: string; name: string }[]; bn: (id: string) => string; onClose: () => void; onSave: (submit: boolean) => Promise<void> | void; onQuickSup: (n: string, p: string) => void }) {
  const p = (id: string) => stock.find((x) => x.id === id);
  // Satuan dari data PO lama (nama) dipetakan ke index satuan produk sekali stok termuat.
  useEffect(() => { if (stock.length && f.items.some((i) => (i as FLine & { unitName?: string }).unitName)) setF({ ...f, items: f.items.map((i) => { const un = (i as FLine & { unitName?: string }).unitName; if (!un) return i; const x = p(i.productId); return { productId: i.productId, q: i.q, biaya: i.biaya, jual: i.jual, cat: i.cat, u: Math.max(0, x?.units.findIndex((u) => u.unitName === un) ?? 0) }; }) }); }, [stock.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const setI = (i: number, patch: Partial<FLine>) => setF({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const total = f.items.reduce((a, i) => a + num(i.q) * num(i.biaya), 0);
  const flag = (i: FLine) => { const x = p(i.productId); if (!x || !num(i.biaya)) return null; const m = x.modal * (x.units[i.u]?.conversion ?? 1), b = num(i.biaya), j = jl(x, i.u); if (j && b >= j) return ['up', 'Biaya ≥ harga jual']; if (m && Math.abs(b - m) / m > 0.1) return [b > m ? 'up' : '', `${b > m ? 'Naik' : 'Turun'} ${Math.round((Math.abs(b - m) / m) * 100)}% dari modal`]; return null; };
  const auto = () => { const low = stock.filter((x) => x.available < x.min && !f.items.some((o) => o.productId === x.id)); if (!low.length) return; setF({ ...f, items: [...f.items.filter((o) => o.productId), ...low.map((x) => ({ productId: x.id, u: 0, q: String(Math.max(1, (x.max || x.min * 3) - x.onHand)), biaya: String(x.modal), jual: String(x.retail), cat: '' }))] }); };
  return (
    <Drawer wide title={f.id ? `Edit PO` : 'Buat pesanan pembelian'} onClose={onClose} footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={onClose}>Batal</button><span className="err">{err}</span><button className="btn" onClick={() => void onSave(false)}>Simpan draft</button><button className="btn btn-blue" onClick={() => void onSave(true)}>{sa ? 'Simpan & setujui' : 'Ajukan ke Superadmin'}</button></>}>
      {f.status === 'DITOLAK' && <div className="warnbox">Ditolak Superadmin: {f.reject}. Perbaiki lalu ajukan ulang.</div>}
      <h3 className="h3s">Informasi dasar</h3>
      <div className="grid2">
        <div className="fld"><label className="lbl" htmlFor="po-cab">Cabang *</label><select className="inp" id="po-cab" value={f.branchId} disabled={branches.length < 2} onChange={(e) => setF({ ...f, branchId: e.target.value })}>{branches.map((b) => <option key={b.id} value={b.id}>{bn(b.id)}</option>)}</select></div>
        <div className="fld"><label className="lbl" htmlFor="po-sup">Supplier *</label><div className="row" style={{ flexWrap: 'nowrap' }}><select className="inp" id="po-sup" style={{ flex: 1 }} value={f.supplierId} onChange={(e) => { const s = sups.find((x) => x.id === e.target.value); setF({ ...f, supplierId: e.target.value, contact: s?.phone ?? '', address: s?.address ?? '' }); }}><option value="">Pilih supplier…</option>{sups.filter((s) => s.isActive).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button className="btn" title="Tambah supplier cepat" aria-label="Tambah supplier cepat" style={{ flex: 'none' }} onClick={() => setF({ ...f, qsup: f.qsup ? undefined : { name: '', phone: '' } })}>+</button></div></div>
        <div className="fld"><label className="lbl" htmlFor="po-kontak">Kontak supplier</label><input className="inp" id="po-kontak" value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} /><span className="hint">Terisi otomatis dari Master Supplier</span></div>
        <div className="fld"><label className="lbl" htmlFor="po-tgl">Tanggal PO *</label><input className="inp" id="po-tgl" type="date" value={f.poDate} onChange={(e) => setF({ ...f, poDate: e.target.value })} /></div>
        <div className="fld"><label className="lbl" htmlFor="po-kirim">Tanggal pengiriman diharapkan</label><input className="inp" id="po-kirim" type="date" value={f.expectedAt} onChange={(e) => setF({ ...f, expectedAt: e.target.value })} /></div>
        <div className="fld"><label className="lbl" htmlFor="po-syarat">Syarat pembayaran (hari)</label><input className="inp" id="po-syarat" type="number" min={0} value={f.dueDays} onChange={(e) => setF({ ...f, dueDays: e.target.value })} /><span className="hint">Jatuh tempo {fmtD(addD(f.poDate, num(f.dueDays)))}</span></div>
        <div className="fld"><label className="lbl" htmlFor="po-alamat">Alamat supplier</label><input className="inp" id="po-alamat" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
        <div className="fld"><label className="lbl" htmlFor="po-cat">Catatan</label><input className="inp" id="po-cat" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
      </div>
      {f.qsup && <div className="panel" style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', background: 'var(--canvas)' }}><div className="fld" style={{ flex: 1, minWidth: 180 }}><label className="lbl" htmlFor="qs-n">Nama supplier baru</label><input className="inp" id="qs-n" value={f.qsup.name} onChange={(e) => setF({ ...f, qsup: { ...f.qsup!, name: e.target.value } })} /></div><div className="fld" style={{ flex: 1, minWidth: 160 }}><label className="lbl" htmlFor="qs-t">Telepon</label><input className="inp" id="qs-t" value={f.qsup.phone} onChange={(e) => setF({ ...f, qsup: { ...f.qsup!, phone: e.target.value } })} /></div><button className="btn btn-blue" onClick={() => f.qsup!.name.trim() && onQuickSup(f.qsup!.name.trim(), f.qsup!.phone.trim())}>Simpan supplier</button></div>}
      <div className="row between" style={{ alignItems: 'center' }}><h3 className="h3s" style={{ margin: 0 }}>Item</h3><button className="btn btn-sm" onClick={auto}>Isi dari stok menipis</button></div>
      <div className="scroll panel" style={{ padding: 0 }}><table className="tbl pricegrid" style={{ minWidth: 960 }}>
        <thead><tr><th>Produk</th><th>Satuan</th><th className="num">Kuantitas</th><th className="num">Biaya satuan</th><th className="num">Harga Jual</th><th className="num">Total</th><th>Catatan</th><th /></tr></thead>
        <tbody>{f.items.map((it, i) => { const x = p(it.productId); const fl = flag(it); return (
          <tr key={i}>
            <td><select className="cellinp left" aria-label={`Produk baris ${i + 1}`} style={{ minWidth: 210 }} value={it.productId} onChange={(e) => { const y = p(e.target.value); setI(i, { productId: e.target.value, u: 0, biaya: y ? String(y.modal) : '', jual: y ? String(y.retail) : '' }); }}><option value="">Pilih produk…</option>{stock.filter((s) => s.id === it.productId || !f.items.some((o, k) => k !== i && o.productId === s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>{x && <><br /><span className="hint">Stok {bn(f.branchId)}: {fmtQty(x.units, x.onHand)}</span></>}</td>
            <td><select className="cellinp left" aria-label={`Satuan baris ${i + 1}`} disabled={!x} value={it.u} onChange={(e) => { const u = Number(e.target.value); setI(i, { u, biaya: x ? String(x.modal * (x.units[u]?.conversion ?? 1)) : it.biaya }); }}>{x ? x.units.map((u, j) => <option key={j} value={j}>{u.unitName}{j ? ` (${u.conversion})` : ''}</option>) : <option>-</option>}</select></td>
            <td className="num"><input className="cellinp" inputMode="numeric" aria-label={`Kuantitas baris ${i + 1}`} value={it.q} onChange={(e) => setI(i, { q: e.target.value.replace(/\D/g, '') })} /></td>
            <td className="num"><input className="cellinp" inputMode="numeric" aria-label={`Biaya satuan baris ${i + 1}`} value={it.biaya} onChange={(e) => setI(i, { biaya: e.target.value.replace(/\D/g, '') })} />{fl && <span className={`flag ${fl[0]}`}>{fl[1]}</span>}</td>
            <td className="num"><input className="cellinp" readOnly tabIndex={-1} title="Harga jual mengikuti Master Barang (diatur Superadmin)" aria-label={`Harga jual baris ${i + 1}`} value={x ? rp(jl(x, it.u)) : ''} style={{ background: 'var(--bg2, #f3f4f6)', cursor: 'not-allowed' }} /></td>
            <td className="num"><b>{rp(num(it.q) * num(it.biaya))}</b></td>
            <td><input className="cellinp left" aria-label={`Catatan baris ${i + 1}`} style={{ minWidth: 120 }} value={it.cat} onChange={(e) => setI(i, { cat: e.target.value })} /></td>
            <td>{f.items.length > 1 && <Act label="Hapus" onClick={() => setF({ ...f, items: f.items.filter((_, j) => j !== i) })} />}</td>
          </tr>
        ); })}</tbody>
      </table></div>
      <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setF({ ...f, items: [...f.items, { productId: '', u: 0, q: '1', biaya: '', jual: '', cat: '' }] })}>+ Tambah item</button>
      <div className="totalbar"><span>Total jumlah</span><b>{rp(total)}</b></div>
    </Drawer>
  );
}
