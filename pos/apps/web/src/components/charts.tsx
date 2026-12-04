'use client';

/* Grafik & periode persis preview final (barsHTML, donutHTML, perBar, delta). */
import { useState } from 'react';
import { rp } from '@/lib/fmt';

export const PAL = ['var(--pal0)', 'var(--pal1)', 'var(--pal2)', 'var(--pal3)', 'var(--pal4)', 'var(--pal5)'];
const fmtD = (d: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00`));

export function Delta({ pct }: { pct: number | null | undefined }) {
  if (pct === null || pct === undefined) return null;
  return <span className={`dlt ${pct >= 0 ? 'up' : 'dn'}`}>{pct >= 0 ? '▲' : '▼'} {Math.abs(Math.round(pct))}%</span>;
}

export function Bars({ series, labels, colors }: { series: number[][]; labels: string[]; colors: string[] }) {
  if (!labels.length) return <p className="muted" style={{ margin: '10px 0 0' }}>Belum ada data pada periode ini.</p>;
  const max = Math.max(1, ...series.flat());
  return (
    <>
      <div className="bars" role="img" aria-label="Grafik batang">
        {labels.map((l, i) => (
          <div className="bg" key={l} title={`${fmtD(l)}: ${series.map((s) => rp(s[i] ?? 0)).join(' / ')}`}>
            {series.map((s, k) => <i key={k} style={{ height: `${Math.max(1, (Math.max(0, s[i] ?? 0) / max) * 100)}%`, background: colors[k] }} />)}
          </div>
        ))}
      </div>
      <div className="row between hint"><span>{fmtD(labels[0]!)}</span><span>{fmtD(labels[labels.length - 1]!)}</span></div>
    </>
  );
}

export function Donut({ parts, onPick }: { parts: [string, number][]; onPick?: (k: string) => void }) {
  const tot = parts.reduce((a, p) => a + p[1], 0) || 1, r = 52, C = 2 * Math.PI * r;
  let off = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" width="150" height="150" role="img" aria-label="Donut">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--line)" strokeWidth="22" />
        {parts.map((p, i) => { const len = (p[1] / tot) * C; const el = <circle key={p[0]} cx="70" cy="70" r={r} fill="none" stroke={PAL[i % 6]} strokeWidth="22" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />; off += len; return el; })}
      </svg>
      <div className="legend">
        {parts.length ? parts.map((p, i) => (
          <button key={p[0]} onClick={() => onPick?.(p[0])}><i style={{ background: PAL[i % 6] }} />{p[0]}<b>{Math.round((p[1] / tot) * 100)}%</b><span className="hint">{rp(p[1])}</span></button>
        )) : <span className="muted">Belum ada data.</span>}
      </div>
    </div>
  );
}

const PERS: [string, string][] = [['hari', 'Hari ini'], ['kemarin', 'Kemarin'], ['7', '7 hari'], ['bulan', 'Bulan ini'], ['custom', 'Pilih tanggal']];
const iso = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/** Bar periode (.toolbar > .segs) + pilihan cabang opsional. from/to ISO. */
export function usePeriodBar(extra?: React.ReactNode) {
  const today = iso(new Date());
  const [k, setK] = useState('bulan');
  const [d1, setD1] = useState(today);
  const [d2, setD2] = useState(today);
  const add = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const [a, b] = k === 'hari' ? [today, today] : k === 'kemarin' ? [add(today, -1), add(today, -1)] : k === '7' ? [add(today, -6), today] : k === 'custom' ? [d1, d2] : [`${today.slice(0, 8)}01`, today];
  const from = new Date(`${a}T00:00:00+07:00`).toISOString(), to = new Date(`${b}T23:59:59+07:00`).toISOString();
  const bar = (
    <div className="toolbar">
      <div className="segs" role="group" aria-label="Periode">
        {PERS.map(([key, l]) => <button key={key} aria-pressed={k === key} onClick={() => setK(key)}>{l}</button>)}
      </div>
      {k === 'custom' && <><label className="sr" htmlFor="pd1">Dari</label><input className="sel" type="date" id="pd1" value={d1} onChange={(e) => setD1(e.target.value)} /><label className="sr" htmlFor="pd2">Sampai</label><input className="sel" type="date" id="pd2" value={d2} onChange={(e) => setD2(e.target.value)} /></>}
      {extra}
    </div>
  );
  const fmt = (s: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${s}T00:00:00`));
  return { from, to, bar, label: a === b ? fmt(a) : `${fmt(a)} – ${fmt(b)}` };
}
