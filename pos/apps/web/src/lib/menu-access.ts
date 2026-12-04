'use client';
/* Akses menu per peran (Kepala Cabang) dan per user, diatur Superadmin di Data Master › Akses Menu.
   Tersimpan di setting `menu_access`. Superadmin selalu semua menu; menu khusus Superadmin tidak bisa diberikan. */
import { useEffect, useState } from 'react';
import { api, type Me } from './api';
import { MENU } from './menu';

export interface Access {
  roles?: { KEPALA_CABANG?: string[] }; users?: Record<string, string[]>;
  /** Data Master yang boleh dikelola (tambah/ubah/hapus) Kepala Cabang; selain ini hanya lihat. */
  edit?: { roles?: { KEPALA_CABANG?: string[] }; users?: Record<string, string[]> };
}
export interface Leaf { group: string; label: string; href: string; grantable: boolean }
export const EV = 'menu-access-changed';

/** Semua menu (Dashboard + anak tiap grup) dan apakah boleh diberikan ke Kepala Cabang. */
export const LEAVES: Leaf[] = MENU.flatMap((g) => g.href
  ? [{ group: g.label, label: g.label, href: g.href, grantable: !g.roles || g.roles.includes('KEPALA_CABANG') }]
  : (g.children ?? []).map((c) => ({ group: g.label, label: c.label, href: c.href, grantable: (!g.roles || g.roles.includes('KEPALA_CABANG')) && (!c.roles || c.roles.includes('KEPALA_CABANG')) })));

/** Bawaan Kepala Cabang: semua yang boleh, kecuali Data Master. */
export const DEFAULT_KC = LEAVES.filter((l) => l.grantable && !l.href.startsWith('/master/')).map((l) => l.href);

export function allowedFor(me: Pick<Me, 'id' | 'role'>, acc: Access): Set<string> | null {
  if (me.role === 'SUPERADMIN') return null;
  const own = acc.users?.[me.id];
  const list = own ?? acc.roles?.KEPALA_CABANG ?? DEFAULT_KC;
  const ok = new Set(LEAVES.filter((l) => l.grantable).map((l) => l.href));
  return new Set(list.filter((h) => ok.has(h)));
}

export function useMenuAccess(): [Access, boolean] {
  const [acc, setAcc] = useState<Access>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const load = () => api<{ key: string; value: Access }[]>('/settings').then((r) => { setAcc(r.find((x) => x.key === 'menu_access')?.value ?? {}); setReady(true); }).catch(() => setReady(true));
    void load();
    const f = (e: Event) => setAcc((e as CustomEvent<Access>).detail);
    window.addEventListener(EV, f);
    return () => window.removeEventListener(EV, f);
  }, []);
  return [acc, ready];
}

/** Menu yang sedang dibuka (prefix terpanjang) — dipakai penjaga halaman. */
export const leafOf = (path: string) => LEAVES.filter((l) => path === l.href || path.startsWith(`${l.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];

/** Data Master yang bisa diberi izin Kelola ke Kepala Cabang (server ikut memeriksa). */
export const EDITABLE = ['/master/kategori', '/master/subkategori', '/master/satuan', '/master/barang', '/master/bank', '/master/kategori-konsumen', '/master/metode-pembayaran', '/master/opsi-pengiriman', '/master/supplier', '/master/kategori-pengeluaran'];

export function editAllowed(me: Pick<Me, 'id' | 'role'>, acc: Access, href: string): boolean {
  if (me.role === 'SUPERADMIN') return true;
  if (me.role !== 'KEPALA_CABANG' || !EDITABLE.includes(href)) return false;
  return (acc.edit?.users?.[me.id] ?? acc.edit?.roles?.KEPALA_CABANG ?? []).includes(href);
}
