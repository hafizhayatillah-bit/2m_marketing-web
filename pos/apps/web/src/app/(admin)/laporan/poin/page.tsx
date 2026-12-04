'use client';

import { Act, I } from '@/components/act';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePeriodBar } from '@/components/charts';
import { Cards, Stat } from '@/components/ui';
import { api } from '@/lib/api';
import { rp } from '@/lib/fmt';
import { exportCsv } from '@/lib/csv';

interface R { enabled: boolean; spendPerPoint: number; pointValue: number; rows: { name: string; category: string; spend: number; ok: boolean; points: number }[] }
const CAT: Record<string, string> = { KONSUMEN: 'Retail', WARUNG: 'Warung / Agen', REKAN: 'Rekan' };

export default function LaporanPoinPage() {
  const { from, to, bar } = usePeriodBar(<><div style={{ flex: 1 }} /><button className="btn withic" onClick={() => d && exportCsv('laporan-poin', ['Konsumen', 'Kategori', 'Belanja lunas', 'Poin', 'Nilai tukar'], d.rows.map((r) => [r.name, CAT[r.category] ?? r.category, r.spend, r.points, r.points * d.pointValue]))}><I n="download" />Export Excel</button></>);
  const [d, setD] = useState<R | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<R>(`/reports/points?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`).then(setD).catch((e: Error) => setErr(e.message)); }, [from, to]);
  const total = d?.rows.reduce((a, r) => a + r.points, 0) ?? 0;
  return (
    <>
      <div><h1 className="h1">Laporan Poin</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 780 }}>Poin dari total belanja lunas (setelah pembulatan, tanpa ongkir). Belanja piutang dapat poin setelah dilunasi.{d ? ` Setiap ${rp(d.spendPerPoint)} = 1 poin, 1 poin = ${rp(d.pointValue)}.` : ''}</p></div>
      {d && !d.enabled && <div className="banner" style={{ background: 'var(--warning-50)', color: 'var(--warning)' }}>Program Poin sedang nonaktif, jadi angka di bawah adalah estimasi kalau program dinyalakan. <Link className="linkbtn" href="/master/program-poin">Buka Program Poin</Link></div>}
      {bar}
      {err && <p className="alert" role="alert">{err}</p>}
      <Cards>
        <Stat label={d?.enabled ? 'Poin terbit' : 'Estimasi poin'} value={total.toLocaleString('id-ID')} sub={`${d?.rows.filter((r) => r.points).length ?? 0} konsumen`} />
        <Stat label="Nilai tukar" value={rp(total * (d?.pointValue ?? 0))} sub="kalau semua ditukar" />
      </Cards>
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 640 }}>
          <thead><tr><th>Konsumen</th><th>Kategori</th><th className="num">Belanja lunas</th><th className="num">Poin</th><th className="num">Nilai tukar</th></tr></thead>
          <tbody>
            {d?.rows.map((r) => <tr key={r.name}><td><b>{r.name}</b></td><td>{CAT[r.category] ?? r.category}{!r.ok && <span className="hint"> (tidak ikut program)</span>}</td><td className="num">{rp(r.spend)}</td><td className="num"><b>{r.points.toLocaleString('id-ID')}</b></td><td className="num">{rp(r.points * (d?.pointValue ?? 0))}</td></tr>)}
            {d && d.rows.length === 0 && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 36 }}>Belum ada belanja lunas dari konsumen terdaftar pada periode ini.</td></tr>}
          </tbody>
        </table>
      </div></div>
    </>
  );
}
