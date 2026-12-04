'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/** Panel & dialog dirender ke <body> supaya selalu penuh layar (tidak terpotong oleh animasi/transform halaman). */
function Portal({ children }: { children: React.ReactNode }) {
  const [ok, setOk] = useState(false);
  useEffect(() => setOk(true), []);
  return ok ? createPortal(children, document.body) : null;
}
import { useSession } from '@/lib/session';
import { IChip } from './deco';
export { Cards, H3 } from './deco';

export const inputCls = 'inp';

/** Kepala halaman gaya preview: judul + deskripsi kiri, aksi kanan. */
export function PageTitle({ title, desc, action }: { title: string; desc?: string; action?: React.ReactNode }) {
  return (
    <div className="row between">
      <div style={{ minWidth: 0 }}><h1 className="h1">{title}</h1>{desc && <p className="muted" style={{ margin: '4px 0 0', maxWidth: 680 }}>{desc}</p>}</div>
      {action && <div className="row">{action}</div>}
    </div>
  );
}

export function Card({ children, className = '', style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return <div className={`panel ${className}`} style={style}>{children}</div>;
}

export function Btn({ children, variant = 'primary', size, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'red' | 'ghost' | 'danger' | 'plain'; size?: 'sm' }) {
  const v = variant === 'primary' ? 'btn-blue' : variant === 'red' ? 'btn-red' : variant === 'danger' ? 'btn-danger' : variant === 'plain' ? 'btn-ghost' : '';
  return <button type="button" {...p} className={`btn withic ${v} ${size === 'sm' ? 'btn-sm' : ''} ${p.className ?? ''}`}>{children}</button>;
}

/** Tombol aksi baris tabel: ikon saja (standar .ibtn preview), wajib punya label. */
export function IconBtn({ label, danger, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }) {
  return <button type="button" {...p} aria-label={label} title={label} className={`ibtn ${danger ? 'danger' : ''} ${p.className ?? ''}`}>{children}</button>;
}

export type PillTone = 'on' | 'off' | 'warn' | 'red' | 'blue';
const PILL: Record<PillTone, string> = { on: 'st-on', off: 'st-off', warn: 'st-arc', red: 'st-red', blue: 'st-blue' };
export function Pill({ tone = 'blue', children }: { tone?: PillTone; children: React.ReactNode }) {
  return <span className={`pill ${PILL[tone]}`}>{children}</span>;
}

/** Panel geser dari kanan (.drawer preview) untuk form tambah/ubah dan detail. */
export function Drawer({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <Portal>
      <div className="scrim" onClick={onClose} />
      <aside className={`drawer ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="dhead"><h2>{title}</h2><button className="iconbtn" onClick={onClose} aria-label="Tutup">✕</button></div>
        <div className="dbody">{children}</div>
        {footer && <div className="dfoot">{footer}</div>}
      </aside>
    </Portal>
  );
}

export interface FormField { key: string; label: string; type?: 'text' | 'number' | 'tel' | 'select'; options?: { value: string; label: string }[]; hint?: string; required?: boolean; readOnly?: boolean; upper?: boolean }

/** Form tambah/ubah dalam panel geser. `onSave` melempar Error bila gagal; pesannya tampil di panel. */
export function FormDrawer({ title, fields, initial, onSave, onClose, saveLabel = 'Simpan' }: { title: string; fields: FormField[]; initial: Record<string, string>; onSave: (v: Record<string, string>) => Promise<void>; onClose: () => void; saveLabel?: string }) {
  const [v, setV] = useState<Record<string, string>>(initial);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    for (const f of fields) if (f.required && !(v[f.key] ?? '').trim()) return setErr(`${f.label} wajib diisi`);
    setBusy(true); setErr('');
    try { await onSave(v); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Drawer title={title} onClose={onClose} footer={<><span style={{ marginRight: 'auto' }} /><button className="btn" onClick={onClose}>Batal</button><button className="btn btn-blue" onClick={submit} disabled={busy}>{busy ? 'Menyimpan…' : saveLabel}</button></>}>
      <form className="grid2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {fields.map((f) => (
          <div className="fld" key={f.key}>
            <label className="lbl" htmlFor={`fd-${f.key}`}>{f.label}{f.required ? ' *' : ''}</label>
            {f.type === 'select'
              ? <select id={`fd-${f.key}`} className="inp" value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })}>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              : <input id={`fd-${f.key}`} className="inp" readOnly={f.readOnly} inputMode={f.type === 'number' || f.type === 'tel' ? 'numeric' : undefined} value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: f.type === 'number' || f.type === 'tel' ? e.target.value.replace(/\D/g, '') : f.upper ? e.target.value.toUpperCase() : e.target.value })} />}
            {f.hint && <span className="hint">{f.hint}</span>}
          </div>
        ))}
        <button type="submit" className="sr">Simpan</button>
      </form>
      {err && <p role="alert" className="alert">{err}</p>}
    </Drawer>
  );
}

/** Dialog di tengah layar (.modal preview): pembayaran, tutup shift, konfirmasi. */
export function Modal({ title, onClose, children, footer, width = 560 }: { title: string; onClose?: () => void; children: React.ReactNode; footer?: React.ReactNode; width?: number }) {
  return (
    <Portal>
      <div className="scrim" onClick={onClose} />
      <section className="modal" role="dialog" aria-modal="true" aria-label={title} style={{ width: `min(${width}px, calc(100% - 32px))` }}>
        <div className="dhead"><h2>{title}</h2>{onClose && <button className="iconbtn" onClick={onClose} aria-label="Tutup">✕</button>}</div>
        <div className="dbody">{children}</div>
        {footer && <div className="dfoot">{footer}</div>}
      </section>
    </Portal>
  );
}

/** Saklar on/off (.switch preview). */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="tr" />{label}
    </label>
  );
}

/** Kotak pencarian untuk toolbar tabel (.searchbox preview). */
export function SearchBox({ value, onChange, placeholder = 'Cari…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="searchbox">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

/** Baris toolbar di atas tabel (.toolbar preview). */
export function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="toolbar">{children}</div>;
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="fld">
      <span className="lbl">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Msg({ text, ok }: { text: string; ok?: boolean }) {
  if (!text) return null;
  return <p role="status" className="alert" style={ok ? { background: 'var(--success-50)', color: 'var(--success)' } : undefined}>{text}</p>;
}

/** Pilih cabang aktif dari daftar cabang yang boleh diakses user. */
export function useBranch() {
  const { me } = useSession();
  const [branchId, setBranchId] = useState(me.homeBranchId ?? me.branches[0]?.id ?? '');
  useEffect(() => { if (!branchId && me.branches[0]) setBranchId(me.branches[0].id); }, [branchId, me.branches]);
  const picker = (
    <select aria-label="Cabang" value={branchId} onChange={(e) => setBranchId(e.target.value)} className="sel">
      {me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}
    </select>
  );
  return { branchId, picker };
}

export function Table({ head, children, foot, num }: { head: string[]; children: React.ReactNode; foot?: React.ReactNode; num?: number[] }) {
  return (
    <div className="panel" style={{ padding: 0 }}>
      <div className="scroll">
        <table className="tbl">
          <thead><tr>{head.map((h, i) => <th key={`${h}-${i}`} className={num?.includes(i) ? 'num' : h === '' ? 'act' : ''}>{h || <span className="sr">Aksi</span>}</th>)}</tr></thead>
          <tbody>{children}</tbody>
        </table>
      </div>
      {foot && <div className="tblfoot">{foot}</div>}
    </div>
  );
}

/** Periode laporan: preset + tanggal bebas. from/to dalam ISO. */
export function usePeriod() {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const [start, setStart] = useState(() => { const d = new Date(); d.setDate(1); return iso(d); });
  const [end, setEnd] = useState(() => iso(new Date()));
  const preset = (days: number | 'month') => {
    const e = new Date(), s = new Date();
    if (days === 'month') s.setDate(1); else s.setDate(s.getDate() - (days - 1));
    setStart(iso(s)); setEnd(iso(e));
  };
  const from = new Date(`${start}T00:00:00`).toISOString();
  const to = new Date(`${end}T23:59:59`).toISOString();
  const picker = (
    <div className="row">
      <button className="chip" onClick={() => preset(1)}>Hari ini</button>
      <button className="chip" onClick={() => preset(7)}>7 hari</button>
      <button className="chip" onClick={() => preset('month')}>Bulan ini</button>
      <input type="date" aria-label="Dari" className="sel" value={start} onChange={(e) => setStart(e.target.value)} />
      <span className="muted">–</span>
      <input type="date" aria-label="Sampai" className="sel" value={end} onChange={(e) => setEnd(e.target.value)} />
    </div>
  );
  return { from, to, picker };
}

/** Grafik batang sederhana (SVG) untuk dua seri: Konsumen & Rekan. */
export function BarChart({ data }: { data: { date: string; konsumen: number; rekan: number }[] }) {
  if (data.length === 0) return <p className="py-8 text-center text-sm text-muted">Belum ada data pada periode ini.</p>;
  const max = Math.max(1, ...data.map((d) => Math.max(d.konsumen, d.rekan)));
  const w = Math.max(320, data.length * 44);
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${w} 170`} width={w} height={170} role="img" aria-label="Laba kotor per hari">
        {data.map((d, i) => {
          const x = i * 44 + 8, hk = Math.max(0, (d.konsumen / max) * 120), hr = Math.max(0, (d.rekan / max) * 120);
          return (
            <g key={d.date}>
              <rect x={x} y={140 - hk} width={14} height={hk} rx={3} fill="var(--brand)"><title>{`Konsumen ${d.konsumen.toLocaleString('id-ID')}`}</title></rect>
              <rect x={x + 16} y={140 - hr} width={14} height={hr} rx={3} fill="var(--accent)"><title>{`Rekan ${d.rekan.toLocaleString('id-ID')}`}</title></rect>
              <text x={x + 15} y={158} textAnchor="middle" fontSize="10" fill="var(--muted)">{d.date.slice(8)}/{d.date.slice(5, 7)}</text>
            </g>
          );
        })}
      </svg>
      <div className="flex gap-4 text-[12px] text-muted"><span><b className="text-brand">■</b> Konsumen</span><span><b className="text-accent">■</b> Rekan</span></div>
    </div>
  );
}

export function Stat({ label, value, sub, tone, i = 0, href }: { label: string; value: string; sub?: string; tone?: 'ok' | 'bad' | 'plain'; mark?: string; i?: number; href?: string }) {
  const body = (<>
      <IChip label={label} i={i} />
      <span>{label}</span>
      <b style={tone === 'bad' ? { color: 'var(--accent)' } : tone === 'ok' ? { color: 'var(--success)' } : undefined}>{value}</b>
      {sub && <span className="msub">{sub}</span>}
  </>);
  return href ? <Link href={href} className="mcard hasic" style={{ color: 'inherit', textDecoration: 'none' }}>{body}</Link> : <div className="mcard hasic">{body}</div>;
}
