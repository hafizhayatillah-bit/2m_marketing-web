'use client';

import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { DEFAULT_OPTIONS, invoiceDocument, type InvoiceData, type InvoiceOptions } from '@/lib/invoice';

const KEY = '2m-invoice-default';

/** Dialog "Cetak invoice": pilih format (struk / PDF A4 / dot matrix), bisa dijadikan default. */
export function InvoiceDialog({ saleId, onClose }: { saleId: string; onClose: () => void }) {
  const [data, setData] = useState<InvoiceData | null>(null);
  const [o, setO] = useState<InvoiceOptions>(DEFAULT_OPTIONS);
  const [err, setErr] = useState('');
  const [asDefault, setAsDefault] = useState(false);

  useEffect(() => {
    try { const s = localStorage.getItem(KEY); if (s) setO({ ...DEFAULT_OPTIONS, ...(JSON.parse(s) as Partial<InvoiceOptions>) }); } catch { /* penyimpanan tidak tersedia */ }
    api<InvoiceData>(`/sales/${saleId}/invoice`).then(setData).catch((e: Error) => setErr(e.message));
  }, [saleId]);

  const print = () => {
    if (!data) return;
    if (asDefault) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* abaikan */ } }
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return setErr('Pop-up diblokir browser. Izinkan pop-up untuk mencetak.');
    w.document.write(invoiceDocument(data, o));
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  const act = o.format === 'THERMAL' ? 'Cetak struk' : o.format === 'PDF' ? 'Unduh PDF' : 'Cetak dot matrix';
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="ivscrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ivbox" role="dialog" aria-modal="true" aria-label="Cetak invoice">
        <div className="row between"><h2 style={{ margin: 0, fontSize: 18 }}>Cetak invoice · {data?.invoiceNo}</h2><button className="ibtn" onClick={onClose} aria-label="Tutup">✕</button></div>
        <div className="segs ivsegs" role="tablist">
          {([['THERMAL', `Struk ${o.thermalMm} mm`], ['PDF', 'Invoice PDF'], ['DOTMATRIX', 'Dot matrix']] as const).map(([k, l]) => <button key={k} role="tab" aria-pressed={o.format === k} onClick={() => setO({ ...o, format: k })}>{l}</button>)}
        </div>
        <div className="toolbar">
          {o.format === 'THERMAL' && <><label className="hint" htmlFor="ivw">Lebar</label><select className="sel" id="ivw" value={o.thermalMm} onChange={(e) => setO({ ...o, thermalMm: Number(e.target.value) as 58 | 80 })}><option value={58}>58 mm</option><option value={80}>80 mm</option></select></>}
          {o.format === 'DOTMATRIX' && <>
            <label className="hint" htmlFor="ivpaper">Kertas</label><select className="sel" id="ivpaper" value={o.dmPaper} onChange={(e) => setO({ ...o, dmPaper: e.target.value as InvoiceOptions['dmPaper'] })}><option value="9.5x11">9,5 × 11 inci</option><option value="9.5x5.5">9,5 × 5,5 inci (setengah)</option><option value="15x11">15 × 11 inci</option></select>
            <select className="sel" aria-label="Kolom" value={o.dmCols} onChange={(e) => setO({ ...o, dmCols: Number(e.target.value) as 80 | 96 })}><option value={80}>80 kolom</option><option value={96}>96 kolom</option></select>
            <label className="hint" htmlFor="ivrk">Rangkap</label><select className="sel" id="ivrk" value={o.copies} onChange={(e) => setO({ ...o, copies: Number(e.target.value) as 1 | 2 | 3 })}><option value={1}>1 (Asli)</option><option value={2}>2 (Asli, Pelanggan)</option><option value={3}>3 (Asli, Pelanggan, Arsip)</option></select>
          </>}
        </div>
        <div className="ivscroll">{data ? <iframe title="Pratinjau invoice" srcDoc={invoiceDocument(data, o)} style={{ width: '100%', height: 420, border: 'none', background: '#fff', borderRadius: 8 }} /> : <span className="muted">Memuat…</span>}</div>
        {err && <p role="alert" className="alert">{err}</p>}
        <div className="row between" style={{ marginTop: 12 }}>
          <label className="chk"><input type="checkbox" checked={asDefault} onChange={(e) => setAsDefault(e.target.checked)} /><span>Jadikan format default</span></label>
          <div className="row" style={{ gap: 8 }}><button className="btn" onClick={onClose}>Tutup</button><button className="btn btn-blue withic" onClick={print} disabled={!data}>{act}</button></div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
