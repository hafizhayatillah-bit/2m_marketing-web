'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IDLE_HITUNG_MUNDUR, statusIdle } from './kiosk-ux-rules';

const PERISTIWA = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * Deteksi tidak ada sentuhan (#8, WP-09). Setelah `batasDetik` diam muncul peringatan dengan hitung mundur
 * `IDLE_HITUNG_MUNDUR` detik; sentuhan apa pun membatalkannya, kalau habis `habis()` dipanggil.
 * Port dari `kiosk-web/src/lib/idle.ts`; hitungannya di `statusIdle` (murni, dites).
 */
export function useIdle({ aktif, batasDetik, habis }: { aktif: boolean; batasDetik: number; habis: () => void }) {
  const [sisa, setSisa] = useState<number | null>(null);
  const terakhir = useRef(Date.now());
  const habisRef = useRef(habis);
  habisRef.current = habis;

  const lanjut = useCallback(() => { terakhir.current = Date.now(); setSisa(null); }, []);

  useEffect(() => {
    const sentuh = () => { terakhir.current = Date.now(); };
    for (const e of PERISTIWA) window.addEventListener(e, sentuh, { passive: true, capture: true });
    return () => { for (const e of PERISTIWA) window.removeEventListener(e, sentuh, { capture: true }); };
  }, []);

  useEffect(() => {
    if (!aktif) { setSisa(null); return; }
    terakhir.current = Date.now();
    const t = setInterval(() => {
      const s = statusIdle(Date.now() - terakhir.current, batasDetik, IDLE_HITUNG_MUNDUR);
      if (s.fase === 'aktif') setSisa(null);
      else if (s.fase === 'habis') { setSisa(null); terakhir.current = Date.now(); habisRef.current(); }
      else setSisa(s.sisa);
    }, 250);
    return () => clearInterval(t);
  }, [aktif, batasDetik]);

  return { peringatan: sisa !== null, sisa: sisa ?? 0, lanjut };
}
