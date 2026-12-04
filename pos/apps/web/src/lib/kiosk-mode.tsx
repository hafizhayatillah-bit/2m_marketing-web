'use client';

import { createContext, useContext, useEffect, useState } from 'react';

/** Mode kiosk cabang perangkat ini, dari `GET /api/kiosk/config`. */
export interface KioskMode {
  swalayan: boolean;
  branchName: string;
  storeName: string;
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
    const v = JSON.parse(raw) as Partial<KioskMode>;
    return { swalayan: v.swalayan === true, branchName: String(v.branchName ?? ''), storeName: String(v.storeName ?? '2M Sembako') };
  } catch { return null; }
}
export function saveKioskConfig(m: KioskMode) {
  try { localStorage.setItem(KIOSK_CONFIG_KEY, JSON.stringify({ swalayan: m.swalayan, branchName: m.branchName, storeName: m.storeName })); } catch { /* penyimpanan penuh/diblokir */ }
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
        const b = (await res.json()) as Partial<KioskMode>;
        const next: KioskMode = { swalayan: b.swalayan === true, branchName: String(b.branchName ?? initial.branchName), storeName: String(b.storeName ?? initial.storeName) };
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
