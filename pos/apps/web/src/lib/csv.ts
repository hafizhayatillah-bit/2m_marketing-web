/* Export & import tabel di semua halaman.
   Export: file Excel (.xlsx) dibuat server; kalau gagal (offline) jatuh ke CSV.
   Import: .xlsx atau .csv. Judul kolom dinormalkan supaya file hasil Export bisa langsung di-import lagi
   ("Nama kategori" → juga dibaca sebagai "nama", "Kode bank" tetap "kode bank", dst). */

const toCsv = (head: string[], rows: (string | number)[][]) => {
  const esc = (v: string | number) => { const s = String(v ?? ''); return /[";\n,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [head, ...rows].map((r) => r.map(esc).join(';')).join('\n');
};
const save = (blob: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };

export function exportCsv(name: string, head: string[], rows: (string | number)[][]) {
  void (async () => {
    try {
      const res = await fetch('/api/io/xlsx', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, head, rows: rows.map((r) => r.map((v) => (typeof v === 'number' ? v : String(v ?? '')))) }) });
      if (!res.ok) throw new Error(String(res.status));
      save(await res.blob(), `${name}.xlsx`);
    } catch {
      save(new Blob([toCsv(head, rows)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
    }
  })();
}

/** Judul kolom → kunci kecil tanpa tanda (*, titik dua, satuan dalam kurung). */
const norm = (h: string) => h.replace(/^﻿/, '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[*:]/g, '').replace(/\s+/g, ' ').trim();

function toRecords(table: string[][]): Record<string, string>[] {
  const rows = table.filter((r) => r.some((x) => String(x ?? '').trim()));
  const [h, ...body] = rows;
  if (!h) return [];
  const keys = h.map((k) => norm(String(k ?? '')));
  return body.map((r) => {
    const o: Record<string, string> = {};
    keys.forEach((k, i) => { if (k) o[k] = String(r[i] ?? '').trim(); });
    // alias umum: "nama kategori"/"nama supplier"/"nama bank" → "nama"; "nama lengkap" → "nama"
    if (o.nama === undefined) { const k = keys.find((x) => x.startsWith('nama ')); if (k) o.nama = o[k]!; }
    if (o.keterangan === undefined && o.deskripsi !== undefined) o.keterangan = o.deskripsi;
    if (o.deskripsi === undefined && o.keterangan !== undefined) o.deskripsi = o.keterangan;
    return o;
  });
}

function parseCsvText(text: string): string[][] {
  text = text.replace(/^﻿/, '');
  const first = text.split('\n')[0] ?? '';
  const sep = (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = []; let cur: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === sep) { cur.push(cell); cell = ''; } else if (c === '\n') { cur.push(cell.replace(/\r$/, '')); rows.push(cur); cur = []; cell = ''; } else cell += c;
  }
  if (cell || cur.length) { cur.push(cell.replace(/\r$/, '')); rows.push(cur); }
  return rows;
}

/** Pilih file Excel (.xlsx) atau CSV lalu ubah jadi baris objek (kunci = judul kolom huruf kecil). */
export function pickCsv(): Promise<Record<string, string>[]> {
  return new Promise((resolve) => {
    const inp = document.createElement('input'); inp.type = 'file';
    inp.accept = '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return resolve([]);
      try {
        let table: string[][];
        if (/\.xlsx$/i.test(f.name)) {
          const b64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(new Error('File tidak bisa dibaca')); r.readAsDataURL(f); });
          const res = await fetch('/api/io/parse', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: b64 }) });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(Array.isArray(j.message) ? j.message[0] : j.message ?? 'File Excel tidak bisa dibaca');
          table = j.rows as string[][];
        } else if (/\.xls$/i.test(f.name)) {
          throw new Error('Format .xls lama tidak didukung. Buka di Excel lalu Save As .xlsx');
        } else table = parseCsvText(await f.text());
        const recs = toRecords(table);
        if (!recs.length) window.alert('File tidak berisi data. Baris pertama harus judul kolom, data mulai baris kedua.');
        resolve(recs);
      } catch (e) { window.alert((e as Error).message); resolve([]); }
    };
    inp.click();
  });
}

/** Tanggal dari Excel/CSV → YYYY-MM-DD. Terima 2026-11-20, 20/11/2026, 20-11-2026. '' bila tidak dikenali. */
export function isoDate(s: string | undefined): string {
  const v = (s ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  return m ? `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : '';
}
