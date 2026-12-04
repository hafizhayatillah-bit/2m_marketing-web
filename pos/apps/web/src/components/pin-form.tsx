'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

/**
 * Form PIN pribadi (dipakai PIN Saya di back office dan halaman PIN Kasir).
 * Kasir hanya boleh membuat PIN kalau punya izin "Konfirmasi bayar kiosk" (dicek juga di server).
 */
export function PinForm() {
  const [st, setSt] = useState<{ hasPin: boolean; canSetPin: boolean } | null>(null);
  const [f, setF] = useState({ pw: '', pin: '', pin2: '' });
  const [msg, setMsg] = useState({ t: '', ok: false });
  useEffect(() => { api<{ hasPin: boolean; canSetPin?: boolean }>('/auth/pin').then((r) => setSt({ hasPin: r.hasPin, canSetPin: r.canSetPin !== false })).catch(() => setSt({ hasPin: false, canSetPin: true })); }, []);
  const has = st?.hasPin ?? null;
  const save = async (clear = false) => {
    if (!clear && !/^\d{4,8}$/.test(f.pin)) return setMsg({ t: 'PIN harus 4–8 angka', ok: false });
    if (!clear && f.pin !== f.pin2) return setMsg({ t: 'Konfirmasi PIN tidak sama', ok: false });
    if (!f.pw) return setMsg({ t: 'Isi kata sandi akun untuk konfirmasi', ok: false });
    try { const r = await api<{ hasPin: boolean }>('/auth/pin', { method: 'POST', json: { currentPassword: f.pw, pin: clear ? null : f.pin } }); setSt((s) => ({ canSetPin: s?.canSetPin ?? true, hasPin: r.hasPin })); setF({ pw: '', pin: '', pin2: '' }); setMsg({ t: clear ? 'PIN dihapus' : 'PIN disimpan', ok: true }); }
    catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  };
  if (st && !st.canSetPin) {
    return <section className="panel" style={{ maxWidth: 560 }}><p className="muted" style={{ margin: 0 }}>Akun kamu belum diberi izin <b>Konfirmasi bayar kiosk</b>, jadi belum bisa membuat PIN. Minta Superadmin mengaturnya di Data Master › Izin Aksi.</p></section>;
  }
  return (
    <section className="panel" style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="row between"><b>Status PIN</b>{has === null ? <span className="muted">Memuat…</span> : has ? <span className="pill st-on">Sudah dibuat</span> : <span className="pill st-arc">Belum dibuat</span>}</div>
      <div className="grid2">
        <div className="fld"><label className="lbl" htmlFor="p1">{has ? 'PIN baru' : 'PIN'} (4–8 angka)</label><input id="p1" className="inp" type="password" inputMode="numeric" autoComplete="off" value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '').slice(0, 8) })} /></div>
        <div className="fld"><label className="lbl" htmlFor="p2">Ulangi PIN</label><input id="p2" className="inp" type="password" inputMode="numeric" autoComplete="off" value={f.pin2} onChange={(e) => setF({ ...f, pin2: e.target.value.replace(/\D/g, '').slice(0, 8) })} /></div>
      </div>
      <div className="fld"><label className="lbl" htmlFor="pw">Kata sandi akun</label><input id="pw" className="inp" type="password" autoComplete="current-password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} /><span className="hint">Untuk memastikan yang mengubah PIN adalah kamu. PIN tidak boleh sama dengan PIN rekan di cabang yang sama.</span></div>
      {msg.t && <p className="alert" role="status" style={msg.ok ? { background: 'var(--success-50)', color: 'var(--success)' } : undefined}>{msg.t}</p>}
      <div className="row">{has && <button className="btn btn-danger" onClick={() => void save(true)}>Hapus PIN</button>}<div style={{ flex: 1 }} /><button className="btn btn-blue" onClick={() => void save()}>Simpan PIN</button></div>
    </section>
  );
}
