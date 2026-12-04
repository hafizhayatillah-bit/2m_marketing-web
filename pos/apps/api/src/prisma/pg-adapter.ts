/**
 * Koneksi Postgres untuk PrismaClient (API dan seed) dari satu DATABASE_URL.
 *
 * Dengan driver adapter (Prisma 7), parameter URL `schema` dan `connection_limit`
 * tidak dibaca oleh pg, jadi diterjemahkan di sini:
 * - `schema=pos`        -> opsi `schema` PrismaPg + `search_path` setiap koneksi
 *                          (query mentah memakai nama tabel tanpa schema).
 * - `connection_limit`  -> ukuran pool pg (`max`), bawaan 4.
 * - `sslmode=require`   -> SSL tanpa verifikasi sertifikat, sama seperti libpq
 *                          (pg 8.x menganggapnya verify-full, gagal di pooler Supabase).
 * `prisma migrate` membaca URL yang sama lewat prisma.config.ts dan paham `schema=`.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool, type PoolConfig } from 'pg';

export const DEFAULT_POOL_MAX = 4;

export interface PgSettings {
  pool: PoolConfig;
  schema: string;
}

export function pgSettings(databaseUrl: string | undefined): PgSettings {
  if (!databaseUrl) throw new Error('DATABASE_URL belum diisi');
  const url = new URL(databaseUrl);
  const p = url.searchParams;

  const schema = p.get('schema') || 'public';
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) throw new Error(`Nama schema tidak valid: ${schema}`);

  const limit = Number(p.get('connection_limit') ?? DEFAULT_POOL_MAX);
  if (!Number.isInteger(limit) || limit < 1) throw new Error('connection_limit harus bilangan bulat >= 1');

  const sslmode = p.get('sslmode');
  for (const k of ['schema', 'connection_limit', 'pgbouncer', 'sslmode', 'uselibpqcompat']) p.delete(k);

  const pool: PoolConfig = { connectionString: url.toString(), max: limit };
  if (sslmode === 'require' || sslmode === 'prefer' || sslmode === 'no-verify') pool.ssl = { rejectUnauthorized: false };
  else if (sslmode === 'verify-ca' || sslmode === 'verify-full') pool.ssl = { rejectUnauthorized: true };
  return { pool, schema };
}

export function createPgAdapter(databaseUrl = process.env.DATABASE_URL): PrismaPg {
  const { pool: cfg, schema } = pgSettings(databaseUrl);
  // onConnect ditunggu pg-pool sebelum koneksi baru dipakai; kalau gagal, koneksi dibuang.
  // Butuh koneksi sesi (Supabase Session Pooler / port 5432), bukan transaction mode.
  const pool = new Pool({
    ...cfg,
    onConnect: async (client) => {
      await client.query(`SET search_path TO "${schema}"`);
    },
  });
  return new PrismaPg(pool, { schema, disposeExternalPool: true });
}
