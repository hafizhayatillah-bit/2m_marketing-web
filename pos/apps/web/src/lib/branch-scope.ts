'use client';
/* Pilihan cabang bersama (topbar back office + filter cabang di tiap halaman). '' = Semua cabang. Diingat per perangkat. */
import { useEffect, useState } from 'react';
import { useSession } from './session';

const KEY = 'bo:cab', EV = 'bo-cab-changed';

export function useCab(): [string, (v: string) => void] {
  const { me } = useSession();
  const multi = me.branches.length > 1;
  const def = multi ? '' : me.branches[0]?.id ?? '';
  const valid = (v: string | null) => (v === null ? def : v === '' ? (multi ? '' : def) : me.branches.some((b) => b.id === v) ? v : def);
  const [cab, set] = useState(def);
  useEffect(() => {
    try { set(valid(localStorage.getItem(KEY))); } catch { /* abaikan */ }
    const f = (e: Event) => set(valid((e as CustomEvent<string>).detail));
    window.addEventListener(EV, f);
    return () => window.removeEventListener(EV, f);
  }, [me.branches.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const setCab = (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* abaikan */ } window.dispatchEvent(new CustomEvent(EV, { detail: v })); };
  return [cab, setCab];
}
