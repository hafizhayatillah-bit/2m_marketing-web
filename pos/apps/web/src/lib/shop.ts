'use client';

import { useEffect, useState } from 'react';
import { api } from './api';

/**
 * Apakah toko online bawaan POS menyala (Global Settings › `shop_enabled`)? Mati bawaannya (WP-10).
 * Selama setelan belum terbaca (atau gagal dibaca) dianggap mati, supaya menu dan setelan khusus
 * online tidak sempat berkedip. Aturannya sama dengan API: hanya `true` persis yang menyalakan.
 */
export function useShopEnabled(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let batal = false;
    api<{ key: string; value: unknown }[]>('/settings')
      .then((r) => { if (!batal) setOn(r.find((x) => x.key === 'shop_enabled')?.value === true); })
      .catch(() => undefined);
    return () => { batal = true; };
  }, []);
  return on;
}
