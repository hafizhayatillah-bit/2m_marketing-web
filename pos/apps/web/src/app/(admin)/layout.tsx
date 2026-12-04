'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { NavigationProgress } from '@/components/navigation-progress';
import { Sidebar } from '@/components/sidebar';
import { Topbar } from '@/components/topbar';
import type { Role } from '@/lib/api';
import { SessionProvider, useSession } from '@/lib/session';
import Link from 'next/link';
import { allowedFor, leafOf, useMenuAccess } from '@/lib/menu-access';

// Kasir langsung diarahkan ke layar kasir.
const ADMIN_ROLES: Role[] = ['SUPERADMIN', 'KEPALA_CABANG'];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const toggle = () => { if (window.matchMedia('(max-width:760px)').matches) setMobileOpen((o) => !o); else setCollapsed((c) => !c); };
  return (
    <SessionProvider roles={ADMIN_ROLES}>
      <NavigationProgress />
      <div className="shell">
        <Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onNavigate={() => setMobileOpen(false)} />
        {mobileOpen && <div className="scrim" style={{ zIndex: 45 }} onClick={() => setMobileOpen(false)} />}
        <div className="main">
          <Topbar onToggleSidebar={toggle} />
          {/* Animasi masuk hanya saat pindah menu (key per halaman); interaksi di dalam halaman flat. */}
          <main key={pathname} className="content pagein"><Guard path={pathname}>{children}</Guard></main>
        </div>
      </div>
    </SessionProvider>
  );
}

/** Penjaga halaman: Kepala Cabang yang menunya tidak diberikan tidak bisa membuka halaman lewat URL. */
function Guard({ path, children }: { path: string; children: React.ReactNode }) {
  const { me } = useSession();
  const [acc, ready] = useMenuAccess();
  const can = allowedFor(me, acc), leaf = leafOf(path);
  if (!can || !leaf || path.startsWith('/pin-saya')) return <>{children}</>;
  if (!ready) return null;
  if (can.has(leaf.href)) return <>{children}</>;
  const first = [...can][0];
  return (
    <div className="panel" style={{ maxWidth: 560, margin: '40px auto', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <h1 className="h1" style={{ fontSize: 22 }}>Tidak punya akses</h1>
      <p className="muted" style={{ margin: 0 }}>Menu <b>{leaf.label}</b> tidak diberikan untuk akun kamu. Minta Superadmin mengaturnya di Data Master › Akses Menu.</p>
      {first && <Link className="btn btn-blue" href={first}>Buka menu yang tersedia</Link>}
    </div>
  );
}
