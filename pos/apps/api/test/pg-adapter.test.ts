import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_POOL_MAX, pgSettings } from '../src/prisma/pg-adapter';

const SUPABASE = 'postgresql://postgres.abc:rahasia@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres';

test('schema dan connection_limit dibaca dari URL lalu dibuang dari connection string pg', () => {
  const s = pgSettings(`${SUPABASE}?schema=pos&connection_limit=3&sslmode=require`);
  assert.equal(s.schema, 'pos');
  assert.equal(s.pool.max, 3);
  assert.deepEqual(s.pool.ssl, { rejectUnauthorized: false });
  const cs = new URL(s.pool.connectionString!);
  assert.equal(cs.search, '');
  assert.equal(cs.hostname, 'aws-0-ap-southeast-1.pooler.supabase.com');
  assert.equal(decodeURIComponent(cs.password), 'rahasia');
});

test('tanpa parameter: schema public, pool bawaan, tanpa SSL', () => {
  const s = pgSettings('postgresql://pos:pos@localhost:5432/pos2m');
  assert.equal(s.schema, 'public');
  assert.equal(s.pool.max, DEFAULT_POOL_MAX);
  assert.equal(s.pool.ssl, undefined);
});

test('verify-full tetap memverifikasi sertifikat', () => {
  assert.deepEqual(pgSettings(`${SUPABASE}?sslmode=verify-full`).pool.ssl, { rejectUnauthorized: true });
});

test('nilai tidak valid ditolak', () => {
  assert.throws(() => pgSettings(undefined), /DATABASE_URL/);
  assert.throws(() => pgSettings(`${SUPABASE}?schema=pos";drop`), /schema/);
  assert.throws(() => pgSettings(`${SUPABASE}?connection_limit=0`), /connection_limit/);
});
