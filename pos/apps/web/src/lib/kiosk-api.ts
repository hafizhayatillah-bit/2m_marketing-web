/**
 * Pemanggil API kiosk: header `x-kiosk-token` (perangkat) dan, untuk panel staf, `x-kiosk-staff` (sesi PIN, WP-08).
 * Error membawa `status`: 0 = jaringan putus, supaya bisa dibedakan dari penolakan server.
 */
export async function kfetch<T>(path: string, token: string | null, init: { method?: string; json?: unknown; staff?: string } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      headers: {
        ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { 'x-kiosk-token': token } : {}),
        ...(init.staff ? { 'x-kiosk-staff': init.staff } : {}),
      },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      cache: 'no-store',
    });
  } catch {
    const e = new Error('Tidak ada koneksi internet. Coba lagi.') as Error & { status: number }; e.status = 0; throw e;
  }
  if (!res.ok) {
    let m = 'Terjadi kesalahan. Coba lagi.';
    try { const b = await res.json(); m = Array.isArray(b.message) ? b.message[0] : b.message ?? m; } catch { /* bukan JSON */ }
    if (res.status === 429) m = 'Terlalu banyak percobaan. Tunggu sebentar.';
    const e = new Error(m) as Error & { status: number }; e.status = res.status; throw e;
  }
  return (await res.json()) as T;
}

export const statusOf = (e: unknown) => (e as { status?: number }).status;
