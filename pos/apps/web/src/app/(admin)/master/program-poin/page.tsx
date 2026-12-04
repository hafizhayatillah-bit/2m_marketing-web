'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Msg, PageTitle, Switch } from '@/components/ui';

interface Loyalty { enabled: boolean; appliesTo: string[]; spendPerPoint: number; pointValue: number; minRedeem: number; maxRedeemPercent: number; expireMonthsInactive: number; branchCodes?: string }

export default function ProgramPoinPage() {
  const { me } = useSession();
  const sa = me.role === 'SUPERADMIN';
  const [c, setC] = useState<Loyalty | null>(null);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<{ key: string; value: Loyalty }[]>('/settings').then((r) => setC(r.find((x) => x.key === 'loyalty')?.value ?? null)).catch((e: Error) => setMsg({ t: e.message, ok: false })), []);
  useEffect(() => { void load(); }, [load]);
  const save = async (next: Loyalty, t = 'Program poin disimpan') => { setC(next); try { await api('/settings/loyalty', { method: 'PATCH', json: { value: next } }); setMsg({ t, ok: true }); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); void load(); } };
  if (!c) return <PageTitle title="Program Poin" desc="Memuat…" />;
  const has = (k: string) => c.appliesTo.includes(k);
  const tog = (k: string, v: boolean) => void save({ ...c, appliesTo: v ? [...c.appliesTo, k] : c.appliesTo.filter((x) => x !== k) });
  const num = (k: keyof Loyalty, label: string, hint?: string) => (
    <div className="fld"><label className="lbl" htmlFor={`pn-${k}`}>{label}</label><input className="inp" id={`pn-${k}`} type="number" defaultValue={Number(c[k])} disabled={!sa} onBlur={(e) => { const v = Number(e.target.value); if (v !== c[k]) void save({ ...c, [k]: v }); }} />{hint && <span className="hint">{hint}</span>}</div>
  );
  return (
    <>
      <PageTitle title="Program Poin" desc="Bisa dinyalakan atau dimatikan kapan saja. Saat mati, semua tampilan poin di kasir, struk, layar pelanggan, dan kartu member disembunyikan; saldo yang ada tetap tersimpan." />
      <Msg text={msg.t} ok={msg.ok} />
      <section className="panel row between" style={{ alignItems: 'center' }}>
        <div><h2>Status program</h2><p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>{c.enabled ? 'Pelanggan mendapat dan bisa menukar poin.' : 'Tidak ada poin yang dihitung.'}</p></div>
        <Switch checked={c.enabled} disabled={!sa} onChange={(v) => void save({ ...c, enabled: v }, v ? 'Program poin diaktifkan' : 'Program poin dimatikan')} label={c.enabled ? 'Aktif' : 'Mati'} />
      </section>
      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14, opacity: c.enabled ? 1 : 0.6 }}>
        <h2>Aturan</h2>
        <div className="fld"><span className="lbl">Berlaku untuk</span><div className="row"><Switch checked={has('RETAIL')} disabled={!sa} onChange={(v) => tog('RETAIL', v)} label="Retail" /><Switch checked={has('WARUNG_AGEN')} disabled={!sa} onChange={(v) => tog('WARUNG_AGEN', v)} label="Warung / Agen" /></div><span className="hint">Rekan tidak ikut program poin.</span></div>
        <div className="grid2">
          {num('spendPerPoint', 'Belanja per 1 poin (Rp)', 'Dibulatkan ke bawah')}
          {num('pointValue', 'Nilai 1 poin (Rp)', 'Potongan rupiah saat ditukar')}
          {num('minRedeem', 'Minimum tukar (poin)')}
          {num('maxRedeemPercent', 'Maksimal potongan (% dari total)')}
          {num('expireMonthsInactive', 'Hangus bila tidak aktif (bulan)')}
        </div>
        <p className="hint" style={{ margin: 0 }}>Poin dihitung dari total belanja lunas setelah pembulatan, tanpa ongkir. Belanja piutang dapat poin setelah dilunasi.</p>
      </section>
    </>
  );
}
