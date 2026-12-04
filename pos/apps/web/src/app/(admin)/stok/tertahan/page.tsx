'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Drawer, Msg } from '@/components/ui';

interface Res { group: string; code: string; channel: 'KASIR' | 'KIOSK' | 'ECOMMERCE'; branchId: string; createdAt: string; expiresAt: string; status: 'TERTAHAN' | 'TERJUAL' | 'KEDALUWARSA' | 'DIBATALKAN' | 'DILEPAS'; note: string | null; items: { name: string; qty: number; unit: string }[] }
interface Stock { id: string; name: string; baseUnit: string; onHand: number; reserved: number; available: number }
const CH: Record<string, [string, string]> = { KASIR: ['Kasir', 'ch-kasir'], KIOSK: ['Kiosk', 'ch-kiosk'], ECOMMERCE: ['E-commerce', 'ch-online'] };
const ST: Record<string, [string, string]> = { TERTAHAN: ['Tertahan', 'st-arc'], TERJUAL: ['Terjual', 'st-on'], KEDALUWARSA: ['Kedaluwarsa', 'st-off'], DIBATALKAN: ['Dibatalkan', 'st-off'], DILEPAS: ['Dilepas manual', 'st-off'] };
const chPill = (c: string) => <span className={`ch ${CH[c]?.[1] ?? ''}`}>{CH[c]?.[0] ?? c}</span>;

export default function StokTertahanPage() {
  const { me } = useSession();
  const [rows, setRows] = useState<Res[]>([]);
  const [all, setAll] = useState(false);
  const [cab, setCab] = useCab();
  const [stock, setStock] = useState<Stock[]>([]);
  const [pid, setPid] = useState('');
  const [cfg, setCfg] = useState({ buffer: 5, kasir: 30, kiosk: 15, ecom: 30 });
  const [rel, setRel] = useState<Res | null>(null);
  const [why, setWhy] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const [now, setNow] = useState(Date.now());
  const load = useCallback(async () => { try { setRows(await api<Res[]>(`/stock/reservations${all ? '?all=1' : ''}`)); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } }, [all]);
  useEffect(() => { void load(); const t = setInterval(() => { setNow(Date.now()); }, 1000); const r = setInterval(() => void load(), 15000); return () => { clearInterval(t); clearInterval(r); }; }, [load]);
  useEffect(() => { if (me.branches.length) api<Stock[]>(`/stock?branchId=${cab || 'all'}&q=`).then((s) => { setStock(s); setPid((p) => p || s[0]?.id || ''); }).catch(() => undefined); }, [cab, rows]);
  useEffect(() => { api<{ key: string; value: unknown }[]>('/settings').then((r) => { const v = (k: string, d: number) => Number(r.find((x) => x.key === k)?.value ?? d); setCfg({ buffer: v('shop_ecom_buffer', 5), kasir: v('cart_lock_timeout', 30), kiosk: 15, ecom: 30 }); }).catch(() => undefined); }, []);
  const bname = (id: string) => me.branches.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const ttl = (s: string) => { const ms = new Date(s).getTime() - now; if (ms <= 0) return '0:00'; const m = Math.floor(ms / 60000); return `${m}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`; };
  const p = stock.find((x) => x.id === pid);
  const doRel = async () => {
    if (!rel) return; if (!why) return setMsg({ t: 'Pilih alasan', ok: false });
    try { await api('/stock/reservations/release', { method: 'POST', json: { group: rel.group, reason: why } }); setRel(null); setWhy(''); setMsg({ t: `Kunci ${rel.code} dilepas`, ok: true }); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  };
  const shown = rows.filter((r) => (all || r.status === 'TERTAHAN') && (!cab || r.branchId === cab));
  const pg = usePager(shown, 'data');
  return (
    <>
      <div className="row between"><div><h1 className="h1">Stok Tertahan</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 720 }}>Semua kunci stok dari Kasir, Kiosk, dan E-commerce. Kunci berakhir saat dibayar, dibatalkan, atau lewat batas waktu. Kepala Cabang bisa melepas kunci yang tidak wajar dengan alasan.</p></div></div>
      <Msg text={msg.t} ok={msg.ok} />
      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="row between" style={{ alignItems: 'center' }}>
          <div><h2>Stok per channel</h2><p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>Stok tersedia yang terlihat di tiap channel. Kunci dari satu channel langsung mengurangi stok di semua channel.</p></div>
          <div className="row">
            <label className="sr" htmlFor="sim-c">Cabang</label><select className="sel" id="sim-c" value={cab} disabled={me.branches.length < 2} onChange={(e) => { setCab(e.target.value); setPid(''); }}>{me.branches.length > 1 && <option value="">Semua cabang</option>}{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}</select>
            <label className="sr" htmlFor="sim-p">Produk</label><select className="sel" id="sim-p" value={pid} onChange={(e) => setPid(e.target.value)}>{stock.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </div>
        </div>
        {p && <>
          <div className="statgrid">
            <div className="stat"><span className="muted">Stok fisik</span><b>{p.onHand.toLocaleString('id-ID')}</b></div>
            <div className="stat"><span className="muted">Tertahan</span><b style={{ color: 'var(--warning)' }}>{p.reserved.toLocaleString('id-ID')}</b></div>
            <div className="stat"><span className="muted">Tersedia</span><b style={{ color: 'var(--success)' }}>{p.available.toLocaleString('id-ID')}</b></div>
            <div className="stat"><span className="muted">Satuan</span><b style={{ fontSize: 15 }}>{p.baseUnit}</b></div>
          </div>
          <div className="sim">
            {(['KASIR', 'KIOSK', 'ECOMMERCE'] as const).map((ch) => { const see = Math.max(0, p.available - (ch === 'ECOMMERCE' ? cfg.buffer : 0)); return (
              <div className="lane" key={ch}><h3>{chPill(ch)}</h3><span className="muted" style={{ fontSize: 12.5 }}>Stok yang terlihat di {CH[ch]![0]}</span><span className="big">{see.toLocaleString('id-ID')}</span><span className="hint">{ch === 'ECOMMERCE' && cfg.buffer ? `Tersedia − cadangan toko ${cfg.buffer}` : ' '}</span></div>
            ); })}
          </div>
        </>}
      </section>
      <div className="toolbar">
        <div className="segs" role="group" aria-label="Status"><button aria-pressed={!all} onClick={() => setAll(false)}>Aktif</button><button aria-pressed={all} onClick={() => setAll(true)}>Semua</button></div>
        <div style={{ flex: 1 }} />
        <span className="hint">Batas waktu: Kasir {cfg.kasir} mnt · Kiosk {cfg.kiosk} mnt · E-commerce {cfg.ecom} mnt (Global Settings)</span>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 860 }}>
          <thead><tr><th>Kode checkout</th><th>Channel</th><th>Cabang</th><th>Barang</th><th>Dikunci</th><th>Sisa waktu</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((r) => (
              <tr key={r.group}>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}><b>{r.code}</b></td><td>{chPill(r.channel)}</td><td>{bname(r.branchId)}</td>
                <td>{r.items.map((it, i) => <div key={i}>{it.name} <b>{it.qty.toLocaleString('id-ID')} {it.unit.toLowerCase()}</b></div>)}</td>
                <td>{new Date(r.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</td>
                <td>{r.status === 'TERTAHAN' ? <span className={`ttl ${new Date(r.expiresAt).getTime() - now < 120000 ? 'soon' : ''}`}>{ttl(r.expiresAt)}</span> : <span className="muted">-</span>}</td>
                <td><span className={`pill ${ST[r.status]![1]}`}>{ST[r.status]![0]}</span>{r.note && <><br /><span className="hint">{r.note}</span></>}</td>
                <td className="act">{r.status === 'TERTAHAN' && me.role !== 'KASIR' && <Act label="Lepas" style={{ color: 'var(--accent)' }} onClick={() => { setRel(r); setWhy(''); }} />}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 36 }}>Tidak ada stok yang sedang tertahan.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}</div>
      {rel && (
        <Drawer title={`Lepas kunci ${rel.code}`} onClose={() => setRel(null)} footer={<><button className="btn" onClick={() => setRel(null)}>Batal</button><button className="btn btn-red" onClick={() => void doRel()}>Lepas kunci</button></>}>
          <p style={{ margin: 0 }}>{chPill(rel.channel)} · {bname(rel.branchId)} · {rel.items.map((it) => `${it.name} ${it.qty} ${it.unit.toLowerCase()}`).join(', ')}</p>
          <p className="warnbox" style={{ margin: 0 }}>{rel.channel === 'ECOMMERCE' ? 'Pesanan online ini akan dibatalkan.' : rel.channel === 'KIOSK' ? 'Kode pesanan kiosk tidak berlaku lagi.' : 'Draft transaksi kasir terkait akan dihapus.'}</p>
          <div className="fld"><label className="lbl" htmlFor="rl-r">Alasan *</label><select className="inp" id="rl-r" value={why} onChange={(e) => setWhy(e.target.value)}><option value="">Pilih alasan…</option><option>Pembeli batal</option><option>Ditahan terlalu lama</option><option>Barang rusak saat disiapkan</option><option>Lainnya</option></select></div>
          <span className="hint">Tercatat di audit log atas nama {me.name}.</span>
        </Drawer>
      )}
    </>
  );
}
