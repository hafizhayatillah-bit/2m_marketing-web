'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { idleDetikOf } from './kiosk-ux-rules';

/** Mode kiosk cabang perangkat ini, dari `GET /api/kiosk/config`. */
export interface KioskMode {
  swalayan: boolean;
  branchName: string;
  storeName: string;
  /** Cetak struk otomatis setelah lunas (WP-07). */
  cetakStruk: boolean;
  /** Lebar kertas printer thermal perangkat ini. */
  paperMm: 58 | 80;
  /** Diam berapa detik sebelum "Masih belanja?" (WP-09). */
  idleDetik: number;
  branchAddress: string;
  branchPhone: string;
}
export type KioskModeState = KioskMode & {
  /** `server` = baru dibaca dari API; `cache` = dari localStorage (offline/gagal); `pairing` = dari respons pairing. */
  source: 'server' | 'cache' | 'pairing';
};

export const KIOSK_CONFIG_KEY = 'kiosk-config';

/** Cadangan terakhir di localStorage, dipakai saat API tidak bisa dihubungi (kiosk offline, WP-06). */
export function readKioskConfig(): KioskMode | null {
  try {
    const raw = localStorage.getItem(KIOSK_CONFIG_KEY);
    if (!raw) return null;
    return toKioskMode(JSON.parse(raw) as Partial<KioskMode>);
  } catch { return null; }
}
/** Normalisasi respons API / cadangan. Field yang belum ada (cadangan lama) diberi bawaan; `cetakStruk` ikut `swalayan`. */
type KioskModeInput = Partial<Omit<KioskMode, 'paperMm'>> & { paperMm?: number };
export function toKioskMode(v: KioskModeInput, fb: KioskModeInput = {}): KioskMode {
  const swalayan = (v.swalayan ?? fb.swalayan) === true;
  const cetak = v.cetakStruk ?? fb.cetakStruk;
  return {
    swalayan,
    branchName: String(v.branchName ?? fb.branchName ?? ''),
    storeName: String(v.storeName ?? fb.storeName ?? '2M Sembako'),
    cetakStruk: typeof cetak === 'boolean' ? cetak : swalayan,
    paperMm: Number(v.paperMm ?? fb.paperMm) === 80 ? 80 : 58,
    idleDetik: idleDetikOf(v.idleDetik ?? fb.idleDetik),
    branchAddress: String(v.branchAddress ?? fb.branchAddress ?? ''),
    branchPhone: String(v.branchPhone ?? fb.branchPhone ?? ''),
  };
}
export function saveKioskConfig(m: KioskMode) {
  try { localStorage.setItem(KIOSK_CONFIG_KEY, JSON.stringify(toKioskMode(m))); } catch { /* penyimpanan penuh/diblokir */ }
}
export function clearKioskConfig() {
  try { localStorage.removeItem(KIOSK_CONFIG_KEY); } catch { /* abaikan */ }
}

const Ctx = createContext<KioskModeState | null>(null);

/**
 * Membaca `/kiosk/config` setiap kiosk dibuka. Selama menunggu atau kalau gagal,
 * pakai cadangan localStorage, lalu nilai dari pairing. Token ditolak (401) → `onUnauthorized`.
 */
export function KioskModeProvider({ token, initial, onUnauthorized, children }: {
  token: string;
  initial: KioskMode;
  onUnauthorized: () => void;
  children: React.ReactNode;
}) {
  const [mode, setMode] = useState<KioskModeState>(() => {
    const cached = readKioskConfig();
    return cached ? { ...cached, source: 'cache' } : { ...initial, source: 'pairing' };
  });

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const res = await fetch('/api/kiosk/config', { headers: { 'x-kiosk-token': token }, cache: 'no-store' });
        if (res.status === 401) { if (!off) onUnauthorized(); return; }
        if (!res.ok) return; // tetap pakai cadangan
        const next = toKioskMode((await res.json()) as Partial<KioskMode>, initial);
        saveKioskConfig(next);
        if (!off) setMode({ ...next, source: 'server' });
      } catch { /* offline: tetap pakai cadangan */ }
    })();
    return () => { off = true; };
    // hanya sekali per token (setiap kiosk dibuka / dipasangkan ulang)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return <Ctx.Provider value={mode}>{children}</Ctx.Provider>;
}

/** Mode kiosk saat ini. Dipakai fitur swalayan (kunci layar, offline, cetak struk, panel PIN). */
export function useKioskMode(): KioskModeState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useKioskMode harus dipakai di dalam KioskModeProvider');
  return v;
}
