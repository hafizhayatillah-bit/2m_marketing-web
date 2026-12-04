'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { usePathname } from '@/lib/pathname';
import { api, ApiError, type Me, type Role } from './api';
import { BrandLoader } from '@/components/brand-loader';

interface SessionValue {
  me: Me;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession() {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession dipakai di luar SessionProvider');
  return v;
}

/** Ambil user yang login; arahkan ke /login kalau belum, dan batasi halaman sesuai peran. */
export function SessionProvider({ children, roles }: { children: React.ReactNode; roles?: Role[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    let alive = true;
    api<Me>('/auth/me')
      .then((m) => {
        if (!alive) return;
        
        if (roles && !roles.includes(m.role)) return router.replace(m.role === 'KASIR' ? '/kasir' : '/dashboard');
        setMe(m);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      });
    return () => {
      alive = false;
    };
  }, [pathname, roles, router]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/login');
  }, [router]);

  if (!me) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <BrandLoader label="Memuat…" />
      </div>
    );
  }
  return <SessionContext.Provider value={{ me, logout }}>{children}</SessionContext.Provider>;
}
