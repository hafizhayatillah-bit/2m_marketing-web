'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { IconPrint } from '@/components/icons';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';
import { useShopEnabled } from '@/lib/shop';
import { Drawer, FormDrawer, Modal, Msg, SearchBox } from '@/components/ui';

interface Ord { id: string; number: string; channel: 'KIOSK' | 'ONLINE'; branchId: string; status: string; subtotal: number; deliveryFee: number; total: number; fulfilment: string; customerName: string | null; customerPhone: string | null; address: string | null; note: string | null; refundDone: boolean; createdAt: string; expiresAt: string; log: { t: string; s: string; by: string }[]; payment: { provider: string; status: string; paidAt: string | null } | null; items: { name: string; unitName: string; qty: number; unitPrice: number }[] }
const ST: Record<string, [string, string]> = { MENUNGGU_BAYAR: ['Menunggu bayar', 'st-arc'], DIBAYAR: ['Dibayar', 'st-blue'], DISIAPKAN: ['Disiapkan', 'st-blue'], SIAP_DIAMBIL: ['Siap diambil', 'st-on'], DIKIRIM: ['Dikirim', 'st-on'], SELESAI: ['Selesai', 'st-off'], BATAL: ['Dibatalkan', 'st-red'], KEDALUWARSA: ['Kedaluwarsa', 'st-off'] };
const NEXT = (o: Ord): [string, string] | null => (o.status === 'DIBAYAR' ? ['Siapkan', 'DISIAPKAN'] : o.status === 'DISIAPKAN' ? (o.fulfilment === 'ANTAR' ? ['Kirim', 'DIKIRIM'] : ['Siap diambil', 'SIAP_DIAMBIL']) : ['SIAP_DIAMBIL', 'DIKIRIM'].includes(o.status) ? ['Selesai', 'SELESAI'] : null);
const CANCELABLE = ['MENUNGGU_BAYAR', 'DIBAYAR', 'DISIAPKAN'];
const ago = (s: string) => { const m = Math.round((Date.now() - new Date(s).getTime()) / 60000); return m < 1 ? 'baru saja' : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : new Date(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }); };
const chPill = (c: string) => <span className={`ch ${c === 'KIOSK' ? 'ch-kiosk' : 'ch-online'}`}>{c === 'KIOSK' ? 'Kiosk' : 'E-commerce'}</span>;
const needRefund = (o: Ord) => !!o.note?.startsWith('PERLU REFUND') && !o.refundDone;

export default function PesananPage() {
  const { me } = useSession();
  const shopOn = useShopEnabled(); // toko online bawaan mati bawaannya (WP-10): pesanan yang tampil hanya dari kiosk
  const [rows, setRows] = useState<Ord[]>([]);
  const [f, setF] = useState({ cab: '', ch: '', st: '' });
  const [gcab, setGcab] = useCab();
  useEffect(() => { setF((x) => ({ ...x, cab: gcab })); }, [gcab]);
  const [q, setQ] = useState('');
  const [now, setNow] = useState(Date.now());
  const [view, setView] = useState<Ord | null>(null);
  const [edit, setEdit] = useState<Ord | null>(null);
  const [cx, setCx] = useState<Ord | null>(null);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<Ord[]>('/commerce/orders').then((r) => { setRows(r); setView((v) => (v ? r.find((x) => x.id === v.id) ?? null : v)); }).catch((e: Error) => setMsg({ t: e.message, ok: false })), []);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 15000); const c = setInterval(() => setNow(Date.now()), 1000); return () => { clearInterval(t); clearInterval(c); }; }, [load]);
  const bn = (id: string) => me.branches.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const run = async (fn: () => Promise<unknown>, t: string) => { try { await fn(); setMsg({ t, ok: true }); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const adv = (o: Ord) => { const n = NEXT(o); if (n) void run(() => api(`/commerce/orders/${o.id}`, { method: 'PATCH', json: { to: n[1] } }), `${o.number}: ${n[0].toLowerCase()}`); };
  const ttl = (o: Ord) => { if (o.status !== 'MENUNGGU_BAYAR') return null; const ms = new Date(o.expiresAt).getTime() - now; if (ms <= 0) return null; return <><br /><span className={`ttl ${ms < 120000 ? 'soon' : ''}`}>{Math.floor(ms / 60000)}:{String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}</span></>; };
  const today = new Date().toDateString();
  const shown = rows.filter((o) => (!f.cab || o.branchId === f.cab) && (!f.ch || o.channel === f.ch) && (!f.st || o.status === f.st) && (!q || `${o.number} ${o.customerName ?? ''} ${o.customerPhone ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const cnt = (fn: (o: Ord) => boolean) => rows.filter(fn).length;
  const hari = rows.filter((o) => new Date(o.createdAt).toDateString() === today);
  const omzet = hari.filter((o) => o.payment?.status === 'PAID' && o.status !== 'BATAL').reduce((a, o) => a + o.total, 0);
  const need = rows.filter(needRefund);
  const label = (o: Ord) => { const w = window.open('', '_blank', 'width=420,height=520'); if (!w) return; w.document.write(`<html><body style="font-family:monospace;padding:16px"><h2 style="margin:0">${o.number}</h2><p>${o.customerName ?? 'Pembeli'} · ${o.customerPhone ?? ''}<br>${o.fulfilment === 'ANTAR' ? `Antar: ${o.address ?? ''}` : 'Ambil di toko'}<br>${bn(o.branchId)}</p><hr>${o.items.map((l) => `${l.qty} ${l.unitName} ${l.name}`).join('<br>')}<hr>Total ${rp(o.total)}</body></html>`); w.document.close(); setTimeout(() => w.print(), 200); };
  const pg = usePager(shown, 'pesanan');
  return (
    <>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div><h1 className="h1">{shopOn ? 'Pesanan Masuk' : 'Pesanan dari kiosk'}</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 780 }}>Pesanan dari {shopOn ? 'toko online dan kiosk' : 'kiosk'}. Stok dikunci begitu pesanan dibuat, dan baru berkurang setelah dibayar. Kalau tidak dibayar sampai batas waktu, kuncinya lepas sendiri.</p></div>
        <div className="row">{shopOn && <a className="btn withic" href="/toko" target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Buka toko online</a>}<a className="btn withic" href="/kiosk" target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Buka layar kiosk</a></div>
      </div>
      <Msg text={msg.t} ok={msg.ok} />
      {need.length > 0 && <div className="banner" style={{ background: 'var(--warning-50)', color: 'var(--warning)' }}>{need.length} pesanan batal sudah dibayar dan menunggu refund ke pembeli ({rp(need.reduce((a, o) => a + o.total, 0))}).</div>}
      <div className="cards5">
        <div className="mcard"><span>Menunggu bayar</span><b>{cnt((o) => o.status === 'MENUNGGU_BAYAR')}</b><span>stok sedang dikunci</span></div>
        <div className="mcard"><span>Perlu disiapkan</span><b>{cnt((o) => ['DIBAYAR', 'DISIAPKAN'].includes(o.status))}</b><span>sudah dibayar</span></div>
        <div className="mcard"><span>Siap diambil / dikirim</span><b>{cnt((o) => ['SIAP_DIAMBIL', 'DIKIRIM'].includes(o.status))}</b><span>menunggu serah terima</span></div>
        <div className="mcard"><span>{shopOn ? 'Omzet online hari ini' : 'Omzet kiosk hari ini'}</span><b>{rp(omzet)}</b><span>{hari.length} pesanan</span></div>
      </div>
      <div className="toolbar">
        {me.branches.length > 1 && <select className="sel" aria-label="Cabang" value={f.cab} onChange={(e) => setGcab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((b) => <option key={b.id} value={b.id}>{bn(b.id)}</option>)}</select>}
        {shopOn && <div className="segs" role="group" aria-label="Channel">{([['', 'Semua'], ['ONLINE', 'E-commerce'], ['KIOSK', 'Kiosk']] as const).map(([k, l]) => <button key={k} aria-pressed={f.ch === k} onClick={() => setF({ ...f, ch: k })}>{l}</button>)}</div>}
        <select className="sel" aria-label="Status" value={f.st} onChange={(e) => setF({ ...f, st: e.target.value })}><option value="">Semua status</option>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
        <SearchBox value={q} onChange={setQ} placeholder="Cari nomor, nama, atau HP" />
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => exportCsv('pesanan-masuk', ['Pesanan', 'Waktu', 'Channel', 'Cabang', 'Pembeli', 'HP', 'Isi', 'Layanan', 'Total', 'Status'], shown.map((o) => [o.number, new Date(o.createdAt).toLocaleString('id-ID'), o.channel === 'KIOSK' ? 'Kiosk' : 'E-commerce', bn(o.branchId), o.customerName ?? '', o.customerPhone ?? '', o.items.map((l) => `${l.qty} ${l.unitName} ${l.name}`).join('; '), o.fulfilment === 'ANTAR' ? 'Antar' : 'Ambil', o.total, ST[o.status]?.[0] ?? o.status]))}><I n="download" />Export Excel</button>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 1080 }}>
          <thead><tr><th>Pesanan</th><th>Channel</th><th>Cabang</th><th>Pembeli</th><th>Isi</th><th>Layanan</th><th className="num">Total</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((o) => { const nx = NEXT(o); return (
              <tr key={o.id}>
                <td className="nw"><b>{o.number}</b><br /><span className="hint">{ago(o.createdAt)}</span></td><td>{chPill(o.channel)}</td><td>{bn(o.branchId)}</td>
                <td>{o.customerName ?? (o.channel === 'KIOSK' ? 'Pembeli kiosk' : '-')}<br /><span className="hint">{o.customerPhone ?? '-'}</span></td>
                <td style={{ fontSize: 12.5 }}>{o.items.slice(0, 3).map((l, i) => <div key={i}>{l.qty} {l.unitName.toLowerCase()} {l.name}</div>)}{o.items.length > 3 && <span className="hint">+{o.items.length - 3} lainnya</span>}</td>
                <td>{o.fulfilment === 'ANTAR' ? 'Antar' : 'Ambil'}</td><td className="num">{rp(o.total)}</td>
                <td className="nw"><span className={`pill ${ST[o.status]?.[1] ?? 'st-off'}`}>{ST[o.status]?.[0] ?? o.status}</span>{ttl(o)}{needRefund(o) && <><br /><span className="flag up">refund menunggu</span></>}</td>
                <td className="act">
                  <Act label="Lihat" onClick={() => setView(o)} />
                  {/* WP-12: juga untuk pesanan KIOSK. Cabang mode petugas tidak punya panel PIN staf (khusus swalayan), jadi lunas dikonfirmasi di sini. */}
                  {o.status === 'MENUNGGU_BAYAR' && (o.channel === 'ONLINE' || o.channel === 'KIOSK') && <button className="linkbtn" onClick={() => window.confirm(`Tandai ${o.number} lunas sebesar ${rp(o.total)}? Cocokkan dulu nominal di aplikasi merchant.`) && void run(() => api(`/commerce/orders/${o.id}/confirm-payment`, { method: 'POST' }), `${o.number} dikonfirmasi lunas`)}>Konfirmasi bayar</button>}
                  {nx && <Act label={nx[0]} onClick={() => adv(o)} />}
                  {!['SELESAI', 'BATAL', 'KEDALUWARSA'].includes(o.status) && <Act label="Ubah" onClick={() => setEdit(o)} />}
                  {CANCELABLE.includes(o.status) && <Act label="Batalkan" onClick={() => setCx(o)} />}
                  {['BATAL', 'KEDALUWARSA'].includes(o.status) && !needRefund(o) && <Act label="Hapus" onClick={() => window.confirm(`Hapus ${o.number}?`) && void run(() => api(`/commerce/orders/${o.id}/delete`, { method: 'POST' }), `${o.number} dihapus`)} />}
                </td>
              </tr>
            ); })}
            {shown.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 36 }}>Belum ada pesanan.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}</div>

      {view && (() => { const o = view, nx = NEXT(o); return (
        <Drawer title={o.number} onClose={() => setView(null)} footer={<><button className="btn withic" onClick={() => label(o)}><IconPrint />Cetak label</button>{needRefund(o) && <button className="btn btn-blue" onClick={() => void run(() => api(`/commerce/orders/${o.id}/refunded`, { method: 'POST' }), 'Refund ditandai selesai')}>Refund selesai</button>}{nx ? <button className="btn btn-blue" style={{ marginLeft: 'auto' }} onClick={() => adv(o)}>{nx[0]}</button> : <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => setView(null)}>Tutup</button>}</>}>
          <div className="row" style={{ gap: 8 }}>{chPill(o.channel)}<span className={`pill ${ST[o.status]?.[1] ?? 'st-off'}`}>{ST[o.status]?.[0] ?? o.status}</span></div>
          <div className="kv"><div><span>Cabang</span>{bn(o.branchId)}</div><div><span>Pembeli</span>{o.customerName ?? '-'}</div><div><span>HP</span>{o.customerPhone ?? '-'}</div><div><span>Layanan</span>{o.fulfilment === 'ANTAR' ? 'Antar' : 'Ambil di toko'}</div><div><span>Pembayaran</span>QRIS{o.payment ? ` · ${o.payment.provider}` : ''}</div><div><span>Harga</span>Retail</div></div>
          {o.address && <div className="preview-box"><b>Alamat antar</b>{o.address}</div>}
          {o.note && !o.note.startsWith('PERLU REFUND') && <div className="preview-box"><b>Catatan</b>{o.note}</div>}
          <div className="panel" style={{ padding: 0 }}><table className="tbl" style={{ minWidth: 0 }}>
            <thead><tr><th>Produk</th><th className="num">Qty</th><th className="num">Harga</th><th className="num">Jumlah</th></tr></thead>
            <tbody>{o.items.map((l, i) => <tr key={i}><td><b>{l.name}</b><br /><span className="hint">Harga Retail</span></td><td className="num">{l.qty} {l.unitName}</td><td className="num">{rp(l.unitPrice)}</td><td className="num">{rp(l.qty * l.unitPrice)}</td></tr>)}</tbody>
            <tfoot><tr><td colSpan={3}>Subtotal</td><td className="num">{rp(o.subtotal)}</td></tr>{o.deliveryFee > 0 && <tr><td colSpan={3}>Ongkos kirim</td><td className="num">{rp(o.deliveryFee)}</td></tr>}{o.total - o.subtotal - o.deliveryFee !== 0 && <tr><td colSpan={3}>Pembulatan</td><td className="num">+{rp(o.total - o.subtotal - o.deliveryFee)}</td></tr>}<tr><td colSpan={3}><b>Total</b></td><td className="num"><b>{rp(o.total)}</b></td></tr></tfoot>
          </table></div>
          {o.note?.startsWith('PERLU REFUND') && <div className="warnbox" style={o.refundDone ? { background: 'var(--success-50)', color: 'var(--success)' } : undefined}>Refund {rp(o.total)} ke pembeli: {o.refundDone ? 'selesai' : 'menunggu refund'}. Tidak butuh shift kasir.</div>}
          <h3 className="h3s">Riwayat</h3>
          <ul className="tl"><li>Pesanan dibuat<time>{new Date(o.createdAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · {o.channel === 'KIOSK' ? 'Kiosk' : 'Pembeli'}</time></li>{(o.log ?? []).map((l, i) => <li key={i}>{l.s}<time>{new Date(l.t).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · {l.by}</time></li>)}</ul>
        </Drawer>
      ); })()}
      {edit && (
        <FormDrawer title={`Ubah pesanan ${edit.number}`} onClose={() => setEdit(null)} initial={{ address: edit.address ?? '', note: edit.note?.startsWith('PERLU REFUND') ? '' : edit.note ?? '' }}
          fields={[...(edit.fulfilment === 'ANTAR' ? [{ key: 'address', label: 'Alamat antar', required: true }] : []), { key: 'note', label: 'Catatan' }]}
          onSave={async (v) => { await api(`/commerce/orders/${edit.id}/edit`, { method: 'POST', json: { ...(edit.fulfilment === 'ANTAR' ? { address: v.address } : {}), note: v.note } }); setMsg({ t: 'Pesanan diperbarui', ok: true }); void load(); }} />
      )}
      {cx && (
        <Modal title={`Batalkan ${cx.number}?`} onClose={() => setCx(null)} footer={<><button className="btn" onClick={() => setCx(null)}>Tidak</button><button className="btn btn-red" onClick={() => void run(async () => { await api(`/commerce/orders/${cx.id}`, { method: 'PATCH', json: { to: 'BATAL' } }); setCx(null); }, `${cx.number} dibatalkan`)}>Batalkan pesanan</button></>}>
          <p style={{ margin: 0 }}>{cx.status === 'MENUNGGU_BAYAR' ? 'Kunci stok dilepas dan pembeli tidak bisa membayar lagi.' : 'Pesanan sudah dibayar: stok dikembalikan dan pesanan ditandai perlu refund ke pembeli.'}</p>
        </Modal>
      )}
    </>
  );
}
