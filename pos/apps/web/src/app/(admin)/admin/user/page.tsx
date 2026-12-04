'use client';
import { usePager } from '@/components/pager';

/* Data User — persis preview usersHTML2: filter peran/status, tabel User/Peran/Akses cabang/Login terakhir/Status, aksi ikon. */
import { useCallback, useEffect, useState } from 'react';
import { Act, I } from '@/components/act';
import { api } from '@/lib/api';
import { exportCsv, pickCsv } from '@/lib/csv';
import { useSession } from '@/lib/session';
import { Modal, Msg, SearchBox } from '@/components/ui';

interface U { id: string; username: string; name: string; phone: string | null; role: string; isActive: boolean; allBranches: boolean; locked?: boolean; lastLoginAt: string | null; hasPin?: boolean; homeBranchId?: string | null; branches: { branch: { id?: string; code: string; name: string } }[] }
const ROLE: Record<string, string> = { SUPERADMIN: 'Superadmin', KEPALA_CABANG: 'Kepala Cabang', KASIR: 'Kasir' };
interface F { username: string; name: string; phone: string; role: string; homeBranchId: string; password: string; password2: string; branchIds: string[] }
const short = (n: string) => n.replace('2M Sembako - ', '');
const ago = (d: string) => { const m = Math.round((Date.now() - +new Date(d)) / 60000); return m < 1 ? 'baru saja' : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`; };
const state = (u: U) => (u.locked ? 'Terkunci' : u.isActive ? 'Aktif' : 'Nonaktif');

export default function UserPage() {
  const { me } = useSession();
  const [rows, setRows] = useState<U[]>([]);
  const [q, setQ] = useState(''); const [fr, setFr] = useState(''); const [fs, setFs] = useState('');
  const [edit, setEdit] = useState<null | { id?: string; f: F }>(null);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<null | { title: string; msg: string; ok: string; danger?: boolean; pass?: boolean; go: (p: string) => Promise<unknown> }>(null);
  const [pass, setPass] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(async () => setRows(await api<U[]>('/users')), []);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); setMsg({ t: done, ok: true }); await load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const idOf = (code: string) => me.branches.find((b) => b.code === code)?.id ?? '';
  const save = async () => {
    if (!edit) return; const { f } = edit; setErr('');
    if (!f.username.trim() || !f.name.trim()) return setErr('Username dan nama lengkap wajib diisi');
    if (!f.homeBranchId) return setErr('Pilih divisi tempat pengguna ini berada');
    if (!edit.id && !f.password) return setErr('Kata sandi wajib diisi untuk pengguna baru');
    if (f.password !== f.password2) return setErr('Konfirmasi kata sandi tidak sama');
    // Akses cabang kosong = semua cabang. Superadmin selalu semua cabang.
    const branchIds = f.role === 'SUPERADMIN' ? [] : f.branchIds;
    try {
      if (edit.id) await api(`/users/${edit.id}`, { method: 'PATCH', json: { username: f.username, name: f.name, phone: f.phone || undefined, role: f.role, homeBranchId: f.homeBranchId, branchIds, ...(f.password ? { resetPassword: f.password } : {}) } });
      else await api('/users', { method: 'POST', json: { username: f.username, name: f.name, phone: f.phone || undefined, role: f.role, password: f.password, branchIds, homeBranchId: f.homeBranchId } });
      setMsg({ t: edit.id ? 'Pengguna diperbarui' : `Pengguna ${f.username} dibuat`, ok: true }); setEdit(null); await load();
    } catch (e) { setErr((e as Error).message); }
  };
  const set = (p: Partial<F>) => edit && setEdit({ ...edit, f: { ...edit.f, ...p } });
  const shown = rows.filter((u) => (!fr || u.role === fr) && (!fs || state(u) === fs) && `${u.username} ${u.name}`.toLowerCase().includes(q.toLowerCase()));
  const importUsers = async () => {
    const data = await pickCsv(); if (!data.length) return;
    setPass(''); setAsk({ title: `Import ${data.length} user`, ok: 'Import', pass: true, msg: 'Kolom: username, nama, peran (Superadmin / Kepala Cabang / Kasir), cabang (pisah koma). Semua akun memakai kata sandi awal di bawah. Username yang sudah ada dilewati.',
      go: async (p) => {
        let ok = 0; const bad: string[] = [];
        for (const r of data) {
          const role = Object.entries(ROLE).find(([, l]) => l.toLowerCase() === (r.peran ?? '').toLowerCase())?.[0];
          const ids = (r.cabang ?? '').split(',').map((c) => me.branches.find((b) => short(b.name).toLowerCase() === c.trim().toLowerCase() || b.code === c.trim())?.id).filter(Boolean) as string[];
          if (!role || rows.some((u) => u.username === r.username)) { bad.push(r.username); continue; }
          try { await api('/users', { method: 'POST', json: { username: r.username, name: r.nama || r.username, role, password: p, branchIds: role === 'SUPERADMIN' ? [] : ids, homeBranchId: ids[0] } }); ok++; } catch { bad.push(r.username); }
        }
        setMsg({ t: `${ok} user ditambahkan${bad.length ? `, ${bad.length} dilewati (${bad.slice(0, 5).join(', ')})` : ''}`, ok: true }); await load();
      } });
  };

  const pg = usePager(shown, 'user');
  return (
    <>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div><h1 className="h1">Data User</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 760 }}>Akun petugas dan akses cabangnya. Superadmin melihat semua cabang; Kepala Cabang dan Kasir hanya cabang yang dipilih. Kepala Cabang membuat PIN sendiri di menu PIN Saya.</p></div>
        <button className="btn btn-blue withic" onClick={() => { setErr(''); setEdit({ f: { username: '', name: '', phone: '', role: 'KASIR', homeBranchId: me.homeBranchId ?? me.branches[0]?.id ?? '', password: '', password2: '', branchIds: [] } }); }}><I n="plus" />Tambah user</button>
      </div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="toolbar">
        <label className="sr" htmlFor="ur">Peran</label>
        <select className="sel" id="ur" value={fr} onChange={(e) => setFr(e.target.value)}><option value="">Semua peran</option>{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="sr" htmlFor="us">Status</label>
        <select className="sel" id="us" value={fs} onChange={(e) => setFs(e.target.value)}><option value="">Semua status</option>{['Aktif', 'Nonaktif', 'Terkunci'].map((s) => <option key={s}>{s}</option>)}</select>
        <SearchBox value={q} onChange={setQ} placeholder="Cari username atau nama" />
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => void importUsers()}><I n="upload" />Import</button>
        <button className="btn withic" onClick={() => exportCsv('data-user', ['Username', 'Nama', 'Peran', 'Cabang', 'Telepon', 'Login terakhir', 'Status'], shown.map((u) => [u.username, u.name, ROLE[u.role], u.allBranches ? 'Semua cabang' : u.branches.map((b) => short(b.branch.name)).join(', '), u.phone ?? '', u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('id-ID') : 'Belum pernah', state(u)]))}><I n="download" />Export Excel</button>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 900 }}>
        <thead><tr><th>User</th><th>Peran</th><th>Akses cabang</th><th>Login terakhir</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
        <tbody>
          {pg.rows.map((u) => { const st = state(u); return (
            <tr key={u.id}>
              <td><b>{u.name}</b><br /><span className="hint">{u.username}{u.id === me.id ? ' · kamu' : ''}</span></td>
              <td>{ROLE[u.role]}{(u.role === 'KEPALA_CABANG' || (u.role === 'KASIR' && u.hasPin)) && <><br /><span className="hint">{u.hasPin ? 'PIN sudah dibuat' : 'Belum buat PIN'}</span></>}</td>
              <td>{u.allBranches || u.role === 'SUPERADMIN' ? <span className="pill" style={{ border: '1px solid var(--accent)', color: 'var(--accent)' }}>Semua cabang</span> : u.branches.map((b) => <span key={b.branch.code} className="pill st-blue" style={{ margin: '0 4px 4px 0' }}>{short(b.branch.name)}</span>)}</td>
              <td className="nw">{u.lastLoginAt ? ago(u.lastLoginAt) : 'Belum pernah'}</td>
              <td><span className={`pill ${st === 'Aktif' ? 'st-on' : st === 'Terkunci' ? 'st-red' : 'st-off'}`}>{st}</span></td>
              <td className="act">
                <Act label="Ubah" onClick={() => { setErr(''); setEdit({ id: u.id, f: { username: u.username, name: u.name, phone: u.phone ?? '', role: u.role, homeBranchId: u.homeBranchId ?? '', password: '', password2: '', branchIds: u.allBranches ? [] : u.branches.map((b) => b.branch.id ?? idOf(b.branch.code)).filter(Boolean) } }); }} />
                <Act label="Reset sandi" onClick={() => { setPass(''); setAsk({ title: `Reset kata sandi ${u.username}?`, ok: 'Reset', pass: true, msg: 'Isi kata sandi baru lalu berikan ke user. Sesi yang aktif ikut keluar.', go: (p) => api(`/users/${u.id}`, { method: 'PATCH', json: { resetPassword: p } }) }); }} />
                {u.locked && <Act label="Buka kunci" onClick={() => void run(() => api(`/users/${u.id}`, { method: 'PATCH', json: { unlock: true } }), 'Akun dibuka kuncinya')} />}
                {u.hasPin && <Act label="Hapus PIN" onClick={() => setAsk({ title: `Hapus PIN ${u.name}?`, ok: 'Hapus PIN', danger: true, msg: 'Ia harus membuat PIN baru di menu PIN Saya sebelum bisa menyetujui tutup shift.', go: () => api(`/users/${u.id}`, { method: 'PATCH', json: { clearPin: true } }) })} />}
                <Act label={u.isActive ? 'Arsipkan' : 'Setujui'} onClick={() => setAsk({ title: `${u.isActive ? 'Arsipkan' : 'Aktifkan'} ${u.username}?`, ok: u.isActive ? 'Arsipkan' : 'Aktifkan', danger: u.isActive, msg: u.isActive ? 'Akun tidak bisa login lagi, tapi riwayat transaksi dan shift atas namanya tetap tersimpan.' : 'Akun bisa login lagi dengan kata sandi terakhir.', go: () => api(`/users/${u.id}`, { method: 'PATCH', json: { isActive: !u.isActive } }) })} />
                <Act label="Hapus" onClick={() => setAsk({ title: `Hapus akun ${u.username}?`, ok: 'Hapus', danger: true, msg: 'Hanya akun yang belum punya riwayat transaksi atau shift yang bisa dihapus permanen.', go: () => api(`/users/${u.id}/delete`, { method: 'POST' }) })} />
              </td>
            </tr>); })}
          {shown.length === 0 && <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 40 }}>Tidak ada data yang cocok. Ubah pencarian atau filter.</td></tr>}
        </tbody></table></div>{pg.bar}
      </div>
      {edit && (
        <Modal title={edit.id ? 'Edit Pengguna' : 'Tambah Pengguna'} width={520} onClose={() => setEdit(null)}
          footer={<><span style={{ marginRight: 'auto' }} /><button className="btn" onClick={() => setEdit(null)}>Batal</button><button className="btn btn-blue" onClick={save}>{edit.id ? 'Perbarui Pengguna' : 'Simpan Pengguna'}</button></>}>
          <form className="uform" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <label className="ffld"><span>Username *</span><input value={edit.f.username} onChange={(e) => set({ username: e.target.value.toLowerCase().replace(/\s/g, '') })} autoComplete="off" /></label>
            <label className="ffld"><span>Nama Lengkap *</span><input value={edit.f.name} onChange={(e) => set({ name: e.target.value })} /></label>
            <label className="ffld"><span>Role *</span><select value={edit.f.role} onChange={(e) => set({ role: e.target.value })}>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <div><label className="ffld"><span>Divisi *</span><select value={edit.f.homeBranchId} onChange={(e) => set({ homeBranchId: e.target.value })}><option value="">Pilih divisi…</option>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.code} - {b.name}</option>)}</select></label><small className="hint">Pilih divisi tempat pengguna ini berada</small></div>
            <label className="ffld"><span>Nomor Telepon</span><input inputMode="tel" value={edit.f.phone} onChange={(e) => set({ phone: e.target.value.replace(/[^\d+]/g, '') })} /></label>
            {edit.id && <p style={{ margin: '4px 0 -4px', fontSize: 14 }}>Biarkan kosong untuk mempertahankan kata sandi saat ini</p>}
            <label className="ffld"><span>{edit.id ? 'Kata Sandi' : 'Kata Sandi *'}</span><input type="password" autoComplete="new-password" value={edit.f.password} onChange={(e) => set({ password: e.target.value })} placeholder="Minimal 10 karakter, huruf + angka" /></label>
            <label className="ffld"><span>Konfirmasi Kata Sandi</span><input type="password" autoComplete="new-password" value={edit.f.password2} onChange={(e) => set({ password2: e.target.value })} /></label>
            <div><MultiBranch disabled={edit.f.role === 'SUPERADMIN'} value={edit.f.branchIds} options={me.branches} onChange={(v) => set({ branchIds: v })} />
              <small className="hint">{edit.f.role === 'SUPERADMIN' ? 'Superadmin selalu bisa mengakses semua cabang.' : 'Pilih cabang mana yang dapat diakses pengguna ini. Biarkan kosong untuk akses semua cabang.'}</small></div>
            <button type="submit" className="sr">Simpan</button>
          </form>
          {err && <p role="alert" className="alert">{err}</p>}
        </Modal>
      )}
      {ask && (
        <Modal title={ask.title} onClose={() => setAsk(null)} width={460} footer={<><button className="btn" onClick={() => setAsk(null)} style={{ marginRight: 'auto' }}>Batal</button><button className={`btn ${ask.danger ? 'btn-danger' : 'btn-blue'}`} disabled={ask.pass && pass.length < 10} onClick={() => { const a = ask; setAsk(null); void run(() => a.go(pass), 'Selesai'); }}>{ask.ok}</button></>}>
          <p className="muted" style={{ margin: 0 }}>{ask.msg}</p>
          {ask.pass && <div className="fld"><label className="lbl" htmlFor="a-p">Kata sandi</label><input className="inp" id="a-p" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="min. 10, huruf + angka" /></div>}
        </Modal>
      )}
    </>
  );
}

/** Pilih banyak cabang dalam dropdown (kosong = semua cabang). */
function MultiBranch({ value, options, onChange, disabled }: { value: string[]; options: { id: string; code: string; name: string }[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const label = disabled || !value.length ? '' : options.filter((o) => value.includes(o.id)).map((o) => short(o.name)).join(', ');
  return (
    <div className="ffld" style={{ position: 'relative' }}>
      {label && <span>Akses Cabang</span>}
      <button type="button" className="msel" disabled={disabled} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: label ? 'var(--ink)' : 'var(--ink-2)' }}>{disabled ? 'Semua cabang' : label || 'Akses Cabang'}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8l7 8 7-8z" fill="currentColor" /></svg>
      </button>
      {open && !disabled && (
        <>
          <div className="mpop" role="listbox" aria-multiselectable="true">
            <div className="row between" style={{ padding: '2px 4px 4px' }}><button type="button" className="linkbtn" style={{ padding: '4px 6px' }} onClick={() => onChange([])}>Semua cabang (kosongkan)</button><button type="button" className="linkbtn" style={{ padding: '4px 6px' }} onClick={() => setOpen(false)}>Selesai</button></div>
            {options.map((o) => { const on = value.includes(o.id); return (
              <label key={o.id} className="mopt"><input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])} />{o.code} - {short(o.name)}</label>); })}
          </div>
        </>
      )}
    </div>
  );
}
