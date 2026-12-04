'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Msg, PageTitle, Switch } from '@/components/ui';

interface Perm { key: string; label: string; category: string; allowedRoles: string[]; isActive: boolean }
const ROLES: [string, string][] = [['KEPALA_CABANG', 'Kepala Cabang'], ['KASIR', 'Kasir']];

export default function IzinAksiPage() {
  const [rows, setRows] = useState<Perm[]>([]);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<Perm[]>('/permissions').then(setRows).catch((e: Error) => setMsg({ t: e.message, ok: false })), []);
  useEffect(() => { void load(); }, [load]);
  const save = async (p: Perm, body: Partial<Perm>, t: string) => { try { await api(`/permissions/${p.key}`, { method: 'PATCH', json: body }); setMsg({ t, ok: true }); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  return (
    <>
      <PageTitle title="Izin Aksi" desc="Superadmin selalu boleh. Izin dicek di server, jadi panggilan API langsung juga ditolak. Perubahan tercatat di audit log." />
      <Msg text={msg.t} ok={msg.ok} />
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 720 }}>
          <thead><tr><th>Aksi</th><th>Kategori</th><th>Superadmin</th>{ROLES.map((r) => <th key={r[0]}>{r[1]}</th>)}<th>Aktif</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.key}>
              <td><b>{p.label}</b><br /><code className="muted" style={{ fontSize: 11.5 }}>{p.key}</code></td><td>{p.category}</td><td><span className="pill st-on">Selalu</span></td>
              {ROLES.map(([r, l]) => <td key={r}><Switch checked={p.allowedRoles.includes(r)} onChange={(v) => void save(p, { allowedRoles: v ? [...p.allowedRoles, r] : p.allowedRoles.filter((x) => x !== r) }, `${p.label}: ${v ? 'diizinkan' : 'dicabut'} untuk ${l}`)} /></td>)}
              <td><Switch checked={p.isActive} onChange={(v) => void save(p, { isActive: v }, `${p.label} ${v ? 'diaktifkan' : 'dinonaktifkan'}`)} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div></div>
    </>
  );
}
