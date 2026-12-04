'use client';

import { PageTitle } from '@/components/ui';
import { PinForm } from '@/components/pin-form';

/** PIN pribadi Kepala Cabang / Superadmin: selisih kas saat tutup shift, panel staf kiosk swalayan, lepas pairing kiosk. */
export default function PinSayaPage() {
  return (
    <>
      <PageTitle title="PIN Saya" desc="PIN pribadi untuk menyetujui tutup shift dengan selisih kas di atas toleransi, membuka panel staf di kiosk swalayan, dan melepas pairing kiosk. Setiap orang punya PIN sendiri; persetujuan tercatat atas namamu. Jangan berikan PIN ke orang lain." />
      <PinForm />
    </>
  );
}
