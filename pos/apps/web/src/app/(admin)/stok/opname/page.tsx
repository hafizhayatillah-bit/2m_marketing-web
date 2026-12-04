'use client';
import { usePager } from '@/components/pager';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { IconScan } from '@/components/icons';
import { api } from '@/lib/api';
import { rp } from '@/lib/fmt';
import { n0 } from '@/lib/stock';
import { useSession } from '@/lib/session';
import { Drawer, Msg } from '@/components/ui';

interface Cnt { id: string; number: string | null; branchId: string; categoryId: string | null; status: 'DRAFT' | 'DIKIRIM' | 'FINAL' | 'DITOLAK'; note: string | null; createdAt: string; createdBy: string; items: number; counted: number }
interface Row { productId: string; name: string; code: string; baseUnit: string; barcodes: string[]; modal: number; system?: number; counted: number | null; delta?: number | null }
interface Sheet extends Omit<Cnt, 'items' | 'counted'> { rows: Row[] }
const ST: Record<Cnt['status'], [string, string]> = { DRAFT: ['Berjalan', 'st-off'], DIKIRIM: ['Menunggu finalisasi', 'st-arc'], FINAL: ['Selesai', 'st-on'], DITOLAK: ['Berjalan', 'st-off'] };

export default function OpnamePage() {
  const { me } = useSession();
  const sa = me.role === 'SUPERADMIN';
  const [list, setList] = useState<Cnt[]>([]);
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [start, setStart] = useState<{ cab: string; kat: string } | null>(null);
  const [scan, setScan] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<Cnt[]>('/stock-flow/counts').then(setList).catch((e: Error) => setMsg({ t: e.message, ok: false })), []);
  useEffect(() => { void load(); void api<{ id: string; name: string }[]>('/master/categories').then(setCats).catch(() => undefined); }, [load]);
  const bn = (id: string) => me.branches.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const kn = (id: string | null) => (id ? cats.find((c) => c.id === id)?.name ?? '-' : 'Semua kategori');
  const at = (s: string) => new Date(s).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const run = async (fn: () => Promise<unknown>, t: string) => { try { await fn(); setMsg({ t, ok: true }); void load(); return true; } catch (e) { setMsg({ t: (e as Error).message, ok: false }); return false; } };
  const open = async (id: string) => { try { setSheet(await api<Sheet>(`/stock-flow/counts/${id}`)); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const saveCounts = () => api(`/stock-flow/counts/${sheet!.id}`, { method: 'PATCH', json: { lines: sheet!.rows.map((r) => ({ productId: r.productId, system: r.system, counted: r.counted })) } });

  const pg = usePager(list, 'opname');
  if (sheet) {
    const editable = sheet.status === 'DRAFT' || sheet.status === 'DITOLAK';
    const setC = (i: number, v: string) => setSheet({ ...sheet, rows: sheet.rows.map((r, j) => (j === i ? { ...r, counted: v === '' ? null : Number(v.replace(/\D/g, '')) || 0 } : r)) });
    const diffVal = sheet.rows.reduce((a, r) => a + (r.counted === null || r.system === undefined ? 0 : (r.counted - r.system) * r.modal), 0);
    const onScan = (e: React.KeyboardEvent) => { if (e.key !== 'Enter' || !scan.trim()) return; const i = sheet.rows.findIndex((r) => r.barcodes.includes(scan.trim())); if (i < 0) setMsg({ t: `Barcode "${scan}" tidak ada di daftar opname`, ok: false }); else { setSheet({ ...sheet, rows: sheet.rows.map((r, j) => (j === i ? { ...r, counted: (r.counted ?? 0) + 1 } : r)) }); setMsg({ t: `${sheet.rows[i]!.name} +1`, ok: true }); } setScan(''); };
    return (
      <>
        <div className="row between"><div><button className="linkbtn" style={{ padding: 0 }} onClick={() => { setSheet(null); void load(); }}>← Semua stok opname</button><h1 className="h1">{sheet.number ?? 'Stok opname'}</h1><p className="muted" style={{ margin: '4px 0 0' }}>{bn(sheet.branchId)} · {kn(sheet.categoryId)} · dimulai {at(sheet.createdAt)}</p></div>
          <span className={`pill ${ST[sheet.status][1]}`} style={{ fontSize: 13 }}>{ST[sheet.status][0]}</span></div>
        <Msg text={msg.t} ok={msg.ok} />
        {editable && <div className="toolbar"><div className="searchbox" style={{ maxWidth: 420 }}><IconScan /><label className="sr" htmlFor="op-scan">Scan barcode</label><input id="op-scan" value={scan} onChange={(e) => setScan(e.target.value)} onKeyDown={onScan} placeholder="Scan barcode untuk menambah hitungan +1" /></div></div>}
        <div className="panel" style={{ padding: 0 }}><div className="scroll">
          <table className="tbl pricegrid" style={{ minWidth: 760 }}>
            <thead><tr><th>Produk</th>{sheet.rows[0]?.system !== undefined && <th className="num">Stok sistem (potret)</th>}<th className="num">Hitung fisik</th>{sheet.rows[0]?.system !== undefined && <><th className="num">Selisih</th><th className="num">Nilai selisih</th></>}</tr></thead>
            <tbody>{sheet.rows.map((r, i) => { const d = r.counted === null || r.system === undefined ? null : r.counted - r.system; return (
              <tr key={r.productId}>
                <td><b>{r.name}</b><br /><span className="muted" style={{ fontSize: 12 }}>{r.code} · {r.baseUnit}</span></td>
                {r.system !== undefined && <td className="num">{n0(r.system)}</td>}
                <td className="num">{editable ? <input className="cellinp" inputMode="numeric" aria-label={`Hitung ${r.name}`} value={r.counted ?? ''} onChange={(e) => setC(i, e.target.value)} /> : r.counted === null ? '-' : n0(r.counted)}</td>
                {r.system !== undefined && <><td className="num">{d === null ? <span className="muted">belum</span> : <span className={d >= 0 ? 'plus' : 'minus'}>{d >= 0 ? '+' : ''}{n0(d)}</span>}</td><td className="num">{d === null ? '-' : rp(d * r.modal)}</td></>}
              </tr>
            ); })}</tbody>
          </table>
        </div><div className="tblfoot"><span>{sheet.rows.filter((r) => r.counted !== null).length} dari {sheet.rows.length} dihitung</span>{sheet.rows[0]?.system !== undefined && <b style={{ color: 'var(--ink)' }}>Total nilai selisih {rp(diffVal)}</b>}</div></div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          {editable && <><button className="btn" onClick={() => void run(saveCounts, 'Hitungan disimpan')}>Simpan hitungan</button><button className="btn btn-blue" onClick={() => void (async () => { if (await run(async () => { await saveCounts(); await api(`/stock-flow/counts/${sheet.id}/submit`, { method: 'POST' }); }, 'Dikirim ke Superadmin')) await open(sheet.id); })()}>Kirim ke Superadmin</button></>}
          {sheet.status === 'DIKIRIM' && sa && <><button className="btn" onClick={() => void (async () => { if (await run(() => api(`/stock-flow/counts/${sheet.id}/reject`, { method: 'POST' }), 'Dikembalikan untuk dihitung ulang')) await open(sheet.id); })()}>Kembalikan untuk dihitung ulang</button><button className="btn btn-blue" onClick={() => void (async () => { if (await run(() => api(`/stock-flow/counts/${sheet.id}/finalize`, { method: 'POST' }), 'Opname difinalisasi, penyesuaian stok dibuat')) await open(sheet.id); })()}>Finalisasi &amp; buat penyesuaian</button></>}
          {sheet.status === 'DIKIRIM' && !sa && <span className="ro">Menunggu finalisasi Superadmin</span>}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="row between"><div><h1 className="h1">Stok Opname</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 720 }}>Karyawan menghitung fisik (scan barcode atau ketik), lalu hasilnya dikirim ke Superadmin. Penyesuaian stok baru dibuat setelah Superadmin memfinalkan.</p></div>
        <button className="btn btn-blue withic" onClick={() => setStart({ cab: me.homeBranchId ?? me.branches[0]?.id ?? '', kat: '' })}><I n="plus" />Mulai stok opname</button></div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl">
          <thead><tr><th>Nomor</th><th>Cabang</th><th>Kategori</th><th>Dimulai</th><th className="num">Item</th><th className="num">Sudah dihitung</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((o) => (
              <tr key={o.id}>
                <td><b>{o.number ?? o.id.slice(-6).toUpperCase()}</b></td><td>{bn(o.branchId)}</td><td>{kn(o.categoryId)}</td><td>{at(o.createdAt)} · {o.createdBy}</td><td className="num">{o.items}</td><td className="num">{o.counted}</td>
                <td><span className={`pill ${ST[o.status][1]}`}>{ST[o.status][0]}</span>{o.status === 'FINAL' && o.note && <><br /><span className="hint">{o.note}</span></>}</td>
                <td className="act"><button className="linkbtn" onClick={() => void open(o.id)}>{o.status === 'DRAFT' || o.status === 'DITOLAK' ? 'Ubah' : 'Lihat'}</button>{(o.status === 'DRAFT' || o.status === 'DITOLAK') && <Act label="Hapus" onClick={() => window.confirm(`Hapus ${o.number ?? 'opname ini'}?`) && void run(() => api(`/stock-flow/counts/${o.id}/delete`, { method: 'POST' }), 'Opname dihapus')} />}</td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 36 }}>Belum ada stok opname. Mulai dari tombol di kanan atas.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}</div>
      {start && (
        <Drawer title="Mulai stok opname" onClose={() => setStart(null)} footer={<><button className="btn" onClick={() => setStart(null)}>Batal</button><button className="btn btn-blue" onClick={() => void (async () => { try { const c = await api<{ id: string }>('/stock-flow/counts', { method: 'POST', json: { branchId: start.cab, categoryId: start.kat || undefined } }); setStart(null); await open(c.id); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } })()}>Mulai</button></>}>
          <div className="grid2">
            <div className="fld"><label className="lbl" htmlFor="op-c">Cabang</label><select className="inp" id="op-c" value={start.cab} disabled={me.branches.length < 2} onChange={(e) => setStart({ ...start, cab: e.target.value })}>{me.branches.map((b) => <option key={b.id} value={b.id}>{bn(b.id)}</option>)}</select></div>
            <div className="fld"><label className="lbl" htmlFor="op-k">Kategori</label><select className="inp" id="op-k" value={start.kat} onChange={(e) => setStart({ ...start, kat: e.target.value })}><option value="">Semua kategori</option>{cats.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></div>
          </div>
          <p className="hint" style={{ margin: 0 }}>Sistem memotret stok saat ini sebagai stok sistem. Penjualan selama penghitungan tetap boleh; selisih dihitung dari potret ini.</p>
        </Drawer>
      )}
    </>
  );
}
