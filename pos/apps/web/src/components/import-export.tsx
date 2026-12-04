'use client';

import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Btn } from '@/components/ui';

interface Result { ok: boolean; dry: boolean; total: number; created?: number; updated?: number; changed?: number; errors: { row: number; message: string }[] }

async function download(path: string, fallback: string) {
  const res = await fetch(`/api${path}`, { credentials: 'include' });
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.message ?? `Gagal mengunduh file (${res.status})`); }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallback;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000); // dicabut terlalu cepat membatalkan unduhan di sebagian browser
}

const toBase64 = (f: File) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1] ?? '');
  r.onerror = () => rej(new Error('File tidak bisa dibaca'));
  r.readAsDataURL(f);
});

/** Export + Template + Import Excel (cek dulu, baru simpan). Tidak dipakai di halaman laporan. */
export function ImportExport({ kind, query = '', onDone, canImport = true }: { kind: 'products' | 'stock' | 'customers'; query?: string; onDone?: () => void; canImport?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<string>('');
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const q = query ? `?${query}` : '';

  const guard = async (fn: () => Promise<void>) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr((e as Error).message); } setBusy(false); };
  const pick = (f?: File) => f && guard(async () => { const b = await toBase64(f); setFile(b); setRes(await api<Result>(`/io/${kind}/import${q}`, { method: 'POST', json: { file: b, dry: true } })); });
  const apply = () => guard(async () => { const r = await api<Result>(`/io/${kind}/import${q}`, { method: 'POST', json: { file, dry: false } }); setRes(r); setFile(''); if (input.current) input.current.value = ''; onDone?.(); });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Btn variant="ghost" className="h-9" disabled={busy} onClick={() => guard(() => download(`/io/${kind}/export${q}`, `${kind}.xlsx`))}>Export Excel</Btn>
        {kind === 'products' && <Btn variant="ghost" className="h-9" disabled={busy} onClick={() => guard(() => download('/io/products/template', 'template-barang.xlsx'))}>Unduh template</Btn>}
        {canImport && (<>
          <input ref={input} type="file" accept=".xlsx" className="sr-only" id={`imp-${kind}`} onChange={(e) => void pick(e.target.files?.[0])} />
          <label htmlFor={`imp-${kind}`} className="flex h-9 cursor-pointer items-center rounded-[10px] border border-line bg-surface px-4 text-sm font-bold text-ink-2 hover:text-brand">Import Excel</label>
        </>)}
      </div>
      {err && <p role="alert" className="rounded-[10px] bg-accent-50 px-3 py-2 text-sm font-semibold text-accent">{err}</p>}
      {res && (
        <div className="rounded-[10px] border border-line bg-surface p-3 text-sm">
          {res.errors.length > 0 ? (
            <><b className="text-accent">{res.errors.length} masalah ditemukan. Perbaiki file lalu import ulang (belum ada data yang disimpan).</b>
              <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5">{res.errors.slice(0, 50).map((e, i) => <li key={i}>{e.row ? `Baris ${e.row}: ` : ''}{e.message}</li>)}</ul></>
          ) : res.dry ? (
            <div className="flex flex-wrap items-center gap-3"><span>File valid: <b>{res.total}</b> data{res.changed !== undefined ? `, ${res.changed} stok berubah` : ''}. Simpan sekarang?</span><Btn className="h-9" disabled={busy} onClick={apply}>Simpan import</Btn><Btn variant="ghost" className="h-9" onClick={() => { setRes(null); setFile(''); }}>Batal</Btn></div>
          ) : (
            <b className="text-success">Import selesai{res.created !== undefined ? `: ${res.created} baru, ${res.updated} diperbarui` : `: ${res.changed} stok disesuaikan`}.</b>
          )}
        </div>
      )}
    </div>
  );
}
