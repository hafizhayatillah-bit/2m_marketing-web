'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, type Me } from '@/lib/api';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/auth/login', { method: 'POST', json: { username, password } });
      
      const me = await api<Me>('/auth/me');
      const next = params.get('next');
      const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
      router.replace(me.role === 'KASIR' ? '/kasir' : safeNext ?? '/dashboard');
    } catch (err) {
      setError((err as Error).message);
      setShake((s) => s + 1);
      setBusy(false);
    }
  }

  return (
    <form key={shake} onSubmit={submit} noValidate className={`card-login rise ${shake ? 'shake' : ''}`}>
      <Image className="pop" style={{ animationDelay: '.1s', width: 46, height: 46, borderRadius: 8 }} src="/logo-2m.png" alt="Logo 2M Sembako" width={46} height={46} priority />
      <div className="rise" style={{ animationDelay: '.25s' }}><h1>Masuk ke Kasir 2M</h1><p className="muted" style={{ marginTop: 6 }}>Username dan kata sandi dari Superadmin.</p></div>
      <div className="fld rise" style={{ animationDelay: '.32s' }}><label className="lbl" htmlFor="u">Username</label><input className="inp" id="u" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} /></div>
      <div className="fld rise" style={{ animationDelay: '.39s' }}><label className="lbl" htmlFor="p">Kata sandi</label><input className="inp" id="p" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="rise" style={{ animationDelay: '.46s', display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 4 }}>
        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? <span className="dots" aria-label="Memproses"><span /><span /><span /><span /></span> : 'Masuk'}
        </button>
        <p className="muted" style={{ textAlign: 'center', fontSize: 12 }}>Gagal 5 kali, akun terkunci 15 menit.</p>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="login">
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
        <Suspense><LoginForm /></Suspense>
      </div>
    </main>
  );
}
