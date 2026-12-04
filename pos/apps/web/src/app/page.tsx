'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

// Ekspor statis tidak punya redirect di server, jadi dialihkan di browser.
export default function Home() {
  const router = useRouter();
  useEffect(() => { router.replace('/dashboard'); }, [router]);
  return null;
}
