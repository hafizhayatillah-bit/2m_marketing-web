'use client';

import Link from 'next/link';
import { PageTitle } from '@/components/ui';
import { PinForm } from '@/components/pin-form';
import { SessionProvider } from '@/lib/session';

/**
 * PIN Saya untuk Kasir (WP-08): Kasir tidak bisa membuka back office, jadi halamannya terpisah.
 * Hanya berguna kalau Kasir diberi izin "Konfirmasi bayar kiosk" (dicek di server).
 */
export default function PinKasirPage() {
  return (
    <SessionProvider>
      <main className="content" style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Link href="/kasir" className="linkbtn" style={{ alignSelf: 'flex-start' }}>← Kembali ke kasir</Link>
        <PageTitle title="PIN Saya" desc="PIN pribadi untuk membuka panel staf di kiosk swalayan (tandai lunas pembayaran QRIS). Konfirmasi tercatat atas namamu. Jangan berikan PIN ke orang lain." />
        <PinForm />
      </main>
    </SessionProvider>
  );
}
