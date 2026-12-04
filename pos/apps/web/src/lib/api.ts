/** Pemanggil API kecil: cookie sesi ikut otomatis, error diubah jadi pesan Bahasa Indonesia. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(`/api${path}`, {
    credentials: 'include',
    ...rest,
    headers: { ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (!res.ok) {
    let message = 'Terjadi kesalahan. Coba lagi.';
    try {
      const body = await res.json();
      message = Array.isArray(body.message) ? body.message[0] : body.message ?? message;
    } catch {
      /* respons bukan JSON */
    }
    if (res.status === 429) message = 'Terlalu banyak percobaan. Tunggu sebentar.';
    throw new ApiError(res.status, message);
  }
  // Endpoint yang mengembalikan null (mis. belum ada shift) dikirim Nest sebagai body kosong.
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export type Role = 'SUPERADMIN' | 'KEPALA_CABANG' | 'KASIR';

export interface Me {
  id: string;
  username: string;
  name: string;
  role: Role;
  roleLabel: string;
  mustChangePassword: boolean;
  homeBranchId: string | null;
  branches: { id: string; code: string; name: string; type: 'RETAIL' | 'DISTRIBUTOR' | 'PABRIK' }[];
}
