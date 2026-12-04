'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Msg, PageTitle, Switch } from '@/components/ui';

interface Setting { key: string; label: string; group: string; type: string; value: unknown; description: string | null }

const GROUPS = ['Branding', 'Kasir', 'Harga & Diskon', 'Stok', 'Omnichannel & Shift', 'Toko Online'];
const HIDE = ['shift_override_pin', 'ecom_buffer'];
const OPTIONS: Record<string, [string, string][]> = { discount_controls_mode: [['enabled', 'Aktif (semua petugas)'], ['force_disabled', 'Dimatikan'], ['conditionally_disabled', 'Aktif bersyarat (Kepala Cabang & Superadmin)']] };
// Khusus toko online bawaan (WP-10): disembunyikan selama shop_enabled mati. shop_enabled sendiri tetap tampil supaya bisa dinyalakan lagi.
const ONLINE_ONLY = ['shop_delivery_flat', 'shop_free_delivery_above', 'shop_ecom_buffer', 'ttl_online'];
const MONEY = ['additional_branch_price', 'cash_tolerance', 'drawer_limit', 'shop_delivery_flat', 'shop_free_delivery_above'];

export default function SettingsPage() {
  const [rows, setRows] = useState<Setting[]>([]);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<Setting[]>('/settings').then(setRows).catch((e: Error) => setMsg({ t: e.message, ok: false })), []);
  useEffect(() => { void load(); }, [load]);
  const save = async (s: Setting, value: unknown) => { try { await api(`/settings/${s.key}`, { method: 'PATCH', json: { value } }); setMsg({ t: `${s.label} disimpan`, ok: true }); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  // Pengaturan berbentuk JSON diatur di halamannya sendiri (Program Poin, Manajemen Menu).
  const shopOn = rows.find((s) => s.key === 'shop_enabled')?.value === true;
  const shown = rows.filter((s) => s.type !== 'json' && !HIDE.includes(s.key) && (shopOn || !ONLINE_ONLY.includes(s.key)));
  const groups = [...new Set(shown.map((s) => s.group))].sort((a, b) => (GROUPS.indexOf(a) + 1 || 99) - (GROUPS.indexOf(b) + 1 || 99));
  return (
    <>
      <PageTitle title="Global Settings" desc="Pengaturan dikelompokkan dan memakai tombol biasa; kunci teknis disembunyikan. Setiap perubahan langsung tersimpan dan tercatat di audit log." />
      <Msg text={msg.t} ok={msg.ok} />
      {groups.map((g) => (
        <section className="panel" style={{ padding: 0 }} key={g}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)' }}><h2>{g}</h2></div>
          <div className="setgroup">
            {shown.filter((s) => s.group === g).map((s) => (
              <div className="setrow" key={s.key}>
                <div className="lab"><b>{s.label}</b><span className="muted" style={{ fontSize: 12.5 }}>{s.description}</span></div>
                {s.type === 'boolean'
                  ? <Switch checked={!!s.value} onChange={(v) => void save(s, v)} label={s.value ? 'Aktif' : 'Mati'} />
                  : OPTIONS[s.key]
                  ? <select className="sel" aria-label={s.label} value={String(s.value ?? '')} onChange={(e) => void save(s, e.target.value)}>{OPTIONS[s.key]!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  : MONEY.includes(s.key)
                  ? <span className="row" style={{ gap: 6 }}><span className="muted">Rp</span><input className="sel" aria-label={s.label} key={String(s.value)} defaultValue={Number(s.value ?? 0).toLocaleString('id-ID')} inputMode="numeric" style={{ width: 140, textAlign: 'right' }}
                      onBlur={(e) => { const v = Number(e.target.value.replace(/\D/g, '')) || 0; if (v !== s.value) void save(s, v); }} /></span>
                  : <input className="sel" aria-label={s.label} defaultValue={String(s.value ?? '')} type={s.type === 'number' ? 'number' : s.key.includes('pin') ? 'password' : 'text'} style={{ width: s.type === 'number' ? 120 : 220 }}
                      onBlur={(e) => { const v = s.type === 'number' ? Number(e.target.value) : e.target.value; if (v !== s.value) void save(s, v); }} />}
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
