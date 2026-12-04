'use client';

import { usePathname as useNextPathname } from 'next/navigation';

/** usePathname tanpa garis miring di akhir. Ekspor statis memakai trailingSlash: true (/master/barang/),
 *  sedangkan menu, hak akses menu, dan halaman membandingkan dengan /master/barang. Pakai ini, bukan
 *  usePathname dari next/navigation. */
export function usePathname(): string {
  const p = useNextPathname() ?? '/';
  return p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
}
