'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Garis progres biru tipis di atas layar setiap pindah menu utama (keputusan Hadad:
 * menu utama wajib beranimasi). Interaksi di dalam halaman tidak memunculkan garis ini.
 */
const DELAY_MS = 0;

export function NavigationProgress() {
  const pathname = usePathname();
  const [width, setWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const delay = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement).closest('a');
      if (!a || a.target === '_blank') return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      pending.current = true;
      if (delay.current) clearTimeout(delay.current);
      delay.current = setTimeout(() => {
        if (!pending.current) return;
        setVisible(true);
        setWidth(12);
        tick.current = setInterval(() => setWidth((w) => (w < 85 ? w + (85 - w) * 0.12 : w)), 120);
      }, DELAY_MS);
    }
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    pending.current = false;
    if (delay.current) clearTimeout(delay.current);
    if (tick.current) clearInterval(tick.current);
    if (!visible) return;
    setWidth(100);
    const t = setTimeout(() => {
      setVisible(false);
      setWidth(0);
    }, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px]">
      <div className="h-full bg-brand transition-[width,opacity] duration-200 ease-out" style={{ width: `${width}%`, opacity: visible ? 1 : 0 }} />
    </div>
  );
}
