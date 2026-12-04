'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Me } from '@/lib/api';
import { SessionProvider, useSession } from '@/lib/session';

function Form() {
  const router = useRouter();
  const { me } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (next !== confirm) return setError('Konfirmasi kata sandi tidak sama');
    setBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', json: { currentPassword: current, newPassword: next } });
      const m = await api<Me>('/auth/me');
      router.replace(m.role === 'KASIR' ? '/kasir' : '/dashboard');
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const field = 'h-[42px] w-full rounded-[10px] border border-[#d5ddec] bg-surface px-3 text-[15px] outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/15';
  return (
    <form onSubmit={submit} className="flex w-full max-w-[400px] animate-rise flex-col gap-4 rounded-[18px] bg-surface p-7 shadow-[0_18px_50px_rgba(0,52,155,0.10)]">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Buat kata sandi baru</h1>
        <p className="mt-1.5 text-sm text-muted">Halo {me.name}. Demi keamanan, ganti kata sandi sebelum mulai bekerja.</p>
      </div>
      {[
        { id: 'cur', label: 'Kata sandi sekarang', v: current, set: setCurrent, ac: 'current-password' },
        { id: 'new', label: 'Kata sandi baru', v: next, set: setNext, ac: 'new-password' },
        { id: 'cnf', label: 'Ulangi kata sandi baru', v: confirm, set: setConfirm, ac: 'new-password' },
      ].map((f) => (
        <div key={f.id} className="flex flex-col gap-[7px]">
          <label htmlFor={f.id} className="text-[13px] font-semibold text-ink-2">{f.label}</label>
          <input id={f.id} type="password" required autoComplete={f.ac} value={f.v} onChange={(e) => f.set(e.target.value)} className={field} />
        </div>
      ))}
      <p className="text-xs text-muted">Minimal 10 karakter, berisi huruf dan angka.</p>
      {error && <p role="alert" className="rounded-lg bg-accent-50 px-3 py-2 text-[13px] font-medium text-accent">{error}</p>}
      <button disabled={busy} className="h-[46px] rounded-[10px] bg-brand text-[15px] font-bold text-white hover:bg-brand-600 disabled:opacity-70">
        {busy ? 'Menyimpan…' : 'Simpan kata sandi'}
      </button>
    </form>
  );
}

export default function ChangePasswordPage() {
  return (
    <SessionProvider>
      <main className="login">
        <Form />
      </main>
    </SessionProvider>
  );
}
