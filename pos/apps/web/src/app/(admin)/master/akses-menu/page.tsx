'use client';

/* Akses Menu: atur menu yang bisa dibuka Kepala Cabang (per peran) dan pengecualian per user. Superadmin selalu semua. */
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { DEFAULT_KC, EDITABLE, EV, LEAVES, type Access } from '@/lib/menu-access';
import { MenuIcon } from '@/components/menu-icons';
import { Msg, PageTitle, Switch } from '@/components/ui';

interface U { id: string; username: string; name: string; role: string; isActive: boolean }
const GROUPS = [...new Set(LEAVES.map((l) => l.group))];

export default function AksesMenuPage() {
  const [acc, setAcc] = useState<Access>({});
  const [users, setUsers] = useState<U[]>([]);
  const [uid, setUid] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(async () => {
    const [st, us] = await Promise.all([api<{ key: string; value: Access }[]>('/settings'), api<U[]>('/users')]);
    setAcc(st.find((x) => x.key === 'menu_access')?.value ?? {});
    const kc = us.filter((u) => u.role === 'KEPALA_CABANG' && u.isActive); setUsers(kc); setUid((x) => x || kc[0]?.id || '');
  }, []);
  useEffect(() => { void load().catch((e: Error) => setMsg({ t: e.message, ok: false })); }, [load]);
  const save = async (next: Access, t: string) => {
    const prev = acc; setAcc(next); window.dispatchEvent(new CustomEvent(EV, { detail: next }));
    try { await api('/settings/menu_access', { method: 'PATCH', json: { value: next } }); setMsg({ t, ok: true }); }
    catch (e) { setAcc(prev); setMsg({ t: (e as Error).message, ok: false }); }
  };
  const roleList = acc.roles?.KEPALA_CABANG ?? DEFAULT_KC;
  const userList = uid ? acc.users?.[uid] : undefined;
  const setRole = (list: string[], t = 'Akses Kepala Cabang disimpan') => void save({ ...acc, roles: { ...(acc.roles ?? {}), KEPALA_CABANG: list } }, t);
  const setUser = (list: string[] | undefined, t: string) => { const users = { ...(acc.users ?? {}) }; if (list) users[uid] = list; else delete users[uid]; void save({ ...acc, users }, t); };
  const uname = users.find((u) => u.id === uid)?.name ?? '';
  // Izin Kelola (tambah/ubah/hapus) Data Master: per peran, atau per user bila user punya akses khusus.
  const roleEdit = acc.edit?.roles?.KEPALA_CABANG ?? [];
  const userEdit = uid ? acc.edit?.users?.[uid] : undefined;
  const setRoleEdit = (l: string[]) => void save({ ...acc, edit: { ...(acc.edit ?? {}), roles: { KEPALA_CABANG: l } } }, 'Izin kelola Kepala Cabang disimpan');
  const setUserEdit = (l: string[] | undefined) => { const us = { ...(acc.edit?.users ?? {}) }; if (l) us[uid] = l; else delete us[uid]; void save({ ...acc, edit: { ...(acc.edit ?? {}), users: us } }, `Izin kelola ${uname} disimpan`); };

  const Matrix = ({ list, onChange, disabled, edit, onEdit }: { list: string[]; onChange: (l: string[]) => void; disabled?: boolean; edit: string[]; onEdit: (l: string[]) => void }) => (
    <div className="panel" style={{ padding: 0, opacity: disabled ? 0.55 : 1 }}>
      {GROUPS.map((g) => { const ls = LEAVES.filter((l) => l.group === g), gr = ls.filter((l) => l.grantable), allOn = gr.length > 0 && gr.every((l) => list.includes(l.href)); return (
        <div key={g}>
          <div className="menurow"><span className="pill" style={{ background: 'var(--brand-50)', color: 'var(--brand)' }}>Grup menu</span><b style={{ flex: 1 }}>{g}</b>
            {gr.length > 0 && <Switch checked={allOn} disabled={disabled} label={allOn ? 'Semua' : 'Sebagian'} onChange={(v) => onChange(v ? [...new Set([...list, ...gr.map((l) => l.href)])] : list.filter((h) => !gr.some((l) => l.href === h)))} />}</div>
          {ls.filter((l) => l.href !== g || ls.length > 1).map((l) => (
            <div className="menurow child" key={l.href} style={!l.grantable ? { opacity: 0.5 } : undefined}>
              <MenuIcon href={l.href} /><b style={{ flex: 1 }}>{l.label}</b>
              {l.grantable && EDITABLE.includes(l.href) && list.includes(l.href) && (
                <label className="row" style={{ gap: 6, fontSize: 12.5 }} title="Tambah, ubah, dan hapus data. Mati = hanya lihat.">
                  <input type="checkbox" checked={edit.includes(l.href)} disabled={disabled} onChange={(e) => onEdit(e.target.checked ? [...edit, l.href] : edit.filter((h) => h !== l.href))} />Kelola
                </label>)}
              {l.grantable ? <Switch checked={list.includes(l.href)} disabled={disabled} onChange={(v) => { onChange(v ? [...list, l.href] : list.filter((h) => h !== l.href)); if (!v && edit.includes(l.href)) onEdit(edit.filter((h) => h !== l.href)); }} /> : <span className="hint">Khusus Superadmin</span>}
            </div>))}
        </div>); })}
    </div>
  );

  return (
    <>
      <PageTitle title="Akses Menu" desc="Atur menu yang bisa dibuka Kepala Cabang. Pengaturan per peran berlaku untuk semua Kepala Cabang; user tertentu bisa diberi akses khusus. Superadmin selalu bisa semua menu, Kasir hanya layar kasir." />
      <Msg text={msg.t} ok={msg.ok} />
      <div className="grid2w" style={{ alignItems: 'start' }}>
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="row between"><h2 className="h3s" style={{ margin: 0 }}>Peran: Kepala Cabang</h2>
            <button className="linkbtn" style={{ padding: 0 }} onClick={() => setRole(DEFAULT_KC, 'Akses Kepala Cabang dikembalikan ke bawaan')}>Kembalikan bawaan</button></div>
          <p className="hint" style={{ margin: 0 }}>Bawaan: semua menu operasional, tanpa Data Master. Data Master yang dinyalakan bersifat <b>hanya lihat</b>; centang <b>Kelola</b> supaya bisa tambah, ubah, dan hapus.</p>
          <Matrix list={roleList} onChange={(l) => setRole(l)} edit={roleEdit} onEdit={setRoleEdit} />
        </section>
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 className="h3s" style={{ margin: 0 }}>Per user</h2>
          {users.length === 0 ? <p className="muted">Belum ada Kepala Cabang aktif.</p> : <>
            <select className="sel" aria-label="Pilih user" value={uid} onChange={(e) => setUid(e.target.value)}>{users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.username}){acc.users?.[u.id] ? ' · khusus' : ''}</option>)}</select>
            <div className="preview-box">
              <Switch checked={!!userList} label={userList ? `Akses khusus untuk ${uname}` : `${uname} mengikuti pengaturan peran`} onChange={(v) => { const us = { ...(acc.users ?? {}) }, ue = { ...(acc.edit?.users ?? {}) }; if (v) { us[uid] = [...roleList]; ue[uid] = [...roleEdit]; } else { delete us[uid]; delete ue[uid]; } void save({ ...acc, users: us, edit: { ...(acc.edit ?? {}), users: ue } }, v ? `${uname} sekarang punya akses khusus` : `${uname} kembali mengikuti peran`); }} />
              <span className="hint">Nyalakan untuk menambah atau mengurangi menu khusus user ini tanpa mengubah Kepala Cabang lain.</span>
            </div>
            <Matrix list={userList ?? roleList} disabled={!userList} onChange={(l) => setUser(l, `Akses ${uname} disimpan`)} edit={userEdit ?? roleEdit} onEdit={(l) => setUserEdit(l)} />
          </>}
        </section>
      </div>
      <p className="hint" style={{ margin: 0 }}>Menu yang tidak diberikan hilang dari sidebar dan tidak bisa dibuka lewat alamat langsung. Batasan aksi (setujui PO, penyesuaian stok, dll.) tetap diatur di Izin Aksi.</p>
    </>
  );
}
