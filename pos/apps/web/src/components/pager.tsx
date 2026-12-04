'use client';
/* Paginasi tabel: pilihan baris per halaman 10/20/50/100 (diingat per perangkat) + navigasi halaman. */
import { useEffect, useState } from 'react';

const KEY = 'bo:perpage', EV = 'bo-perpage';
const SIZES = [10, 20, 50, 100];

export function usePager<T>(list: T[], label = 'data') {
  const [size, setSize] = useState(20);
  const [page, setPage] = useState(1);
  useEffect(() => {
    try { const v = Number(localStorage.getItem(KEY)); if (SIZES.includes(v)) setSize(v); } catch { /* abaikan */ }
    const f = (e: Event) => setSize((e as CustomEvent<number>).detail);
    window.addEventListener(EV, f); return () => window.removeEventListener(EV, f);
  }, []);
  const n = list.length, pages = Math.max(1, Math.ceil(n / size));
  useEffect(() => { if (page > pages) setPage(pages); }, [pages, page]);
  useEffect(() => { setPage(1); }, [n]);
  const p = Math.min(page, pages), from = (p - 1) * size;
  const rows = list.slice(from, from + size);
  const choose = (v: number) => { setSize(v); setPage(1); try { localStorage.setItem(KEY, String(v)); } catch { /* abaikan */ } window.dispatchEvent(new CustomEvent(EV, { detail: v })); };
  const nums: (number | '…')[] = [];
  for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - p) <= 1) nums.push(i); else if (nums[nums.length - 1] !== '…') nums.push('…');
  const bar = n === 0 ? null : (
    <div className="tblfoot pager">
      <span>{n ? `${from + 1}–${Math.min(from + size, n)} dari ${n.toLocaleString('id-ID')} ${label}` : `0 ${label}`}</span>
      <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <label htmlFor={undefined} className="row" style={{ gap: 6 }}>Baris per halaman
          <select className="sel" style={{ height: 30, padding: '0 8px', fontSize: 12.5 }} value={size} onChange={(e) => choose(Number(e.target.value))} aria-label="Baris per halaman">{SIZES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        </label>
        {pages > 1 && <>
          <button className="pgb" disabled={p === 1} onClick={() => setPage(p - 1)} aria-label="Halaman sebelumnya">‹</button>
          {nums.map((x, i) => x === '…' ? <span key={`e${i}`} style={{ padding: '0 2px' }}>…</span> : <button key={x} className={`pgb ${x === p ? 'on' : ''}`} aria-current={x === p ? 'page' : undefined} onClick={() => setPage(x)}>{x}</button>)}
          <button className="pgb" disabled={p === pages} onClick={() => setPage(p + 1)} aria-label="Halaman berikutnya">›</button>
        </>}
      </span>
    </div>
  );
  return { rows, bar, from };
}
