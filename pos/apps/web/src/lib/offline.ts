/** Penyimpanan offline kasir: IndexedDB (katalog, shift, antrean). Semua fungsi aman dipanggil saat IndexedDB tidak tersedia. */
import type { QueuedSale } from './offline-rules';

const DB = '2m-kasir';
const open = (): Promise<IDBDatabase> =>
  new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('kv');
      r.result.createObjectStore('outbox', { keyPath: 'clientUuid' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

async function tx<T>(store: 'kv' | 'outbox', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((res, rej) => {
    const r = fn(db.transaction(store, mode).objectStore(store));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export const kvGet = <T,>(key: string) => tx<T | undefined>('kv', 'readonly', (s) => s.get(key)).catch(() => undefined);
export const kvSet = (key: string, v: unknown) => tx('kv', 'readwrite', (s) => s.put(v, key)).catch(() => undefined);

/** Nomor urut sementara per terminal (naik terus, tidak pernah dipakai ulang). */
export async function nextOfflineSeq(terminal: string): Promise<number> {
  const k = `seq:${terminal}`;
  const n = ((await kvGet<number>(k)) ?? 0) + 1;
  await kvSet(k, n);
  return n;
}

export interface OutboxItem extends QueuedSale {
  payload: Record<string, unknown>;
  total: number;
  at: string;
  lastError?: string;
}
export const outboxAdd = (i: OutboxItem) => tx('outbox', 'readwrite', (s) => s.put(i));
export const outboxAll = () => tx<OutboxItem[]>('outbox', 'readonly', (s) => s.getAll()).catch(() => [] as OutboxItem[]);
export const outboxRemove = (id: string) => tx('outbox', 'readwrite', (s) => s.delete(id));
