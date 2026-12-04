'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { findLeaf, PHASE_LABEL } from '@/lib/menu';

/** Halaman sementara untuk menu yang dibangun di fase berikutnya. */
export default function ComingSoonPage() {
  const pathname = usePathname();
  const leaf = findLeaf(pathname);
  if (!leaf) {
    return (
      <div className="rounded-[14px] border border-line bg-surface p-8">
        <h1 className="text-xl font-extrabold">Halaman tidak ditemukan</h1>
        <p className="mt-2 text-sm text-muted">Alamat {pathname} tidak ada.</p>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-semibold text-brand">Kembali ke Dashboard</Link>
      </div>
    );
  }
  return (
    <div className="content" style={{ padding: 0 }}>
      <h1 className="h1">{leaf.label}</h1>
      <div className="panel dashed" style={{ padding: 32, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}>
        <span className="badge">{PHASE_LABEL[leaf.phase]}</span>
        <p className="max-w-xl text-sm text-ink-2">
          Halaman ini dibangun di {PHASE_LABEL[leaf.phase]}, sesuai urutan di Spesifikasi Final bagian 10.
          Menu sudah disiapkan supaya struktur dan hak aksesnya bisa dicek dari sekarang.
        </p>
      </div>
    </div>
  );
}
