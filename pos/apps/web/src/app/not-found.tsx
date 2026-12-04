'use client';

import Link from 'next/link';
import { usePathname } from '@/lib/pathname';

/** Alamat yang tidak ada. Pengganti catch-all (admin)/[...slug] yang tidak bisa diekspor statis;
 *  semua menu sudah punya halaman sendiri, jadi pesan "segera hadir" tidak dipakai lagi. */
export default function NotFound() {
  const pathname = usePathname();
  return (
    <main className="min-h-screen p-6">
      <div className="rounded-[14px] border border-line bg-surface p-8">
        <h1 className="text-xl font-extrabold">Halaman tidak ditemukan</h1>
        <p className="mt-2 text-sm text-muted">Alamat {pathname} tidak ada.</p>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-semibold text-brand">Kembali ke Dashboard</Link>
      </div>
    </main>
  );
}
