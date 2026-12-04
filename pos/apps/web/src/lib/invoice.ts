/** Tiga format invoice: struk thermal (58/80 mm), PDF A4, dot matrix teks. Murni, tanpa React. */
import { rp } from './fmt';

export interface InvoiceData {
  invoiceNo: string; createdAt: string; status: string;
  branch: { name: string; address: string | null; phone: string | null } | null;
  customer: { name: string; phone: string | null } | null;
  cashier: string; dueDate: string | null;
  lines: { name: string; unitName: string; qty: number; unitPrice: number }[];
  subtotal: number; discount: number; rounding: number; total: number; paid: number; change: number;
  payments: { method: string; amount: number }[]; hasPiutang: boolean;
}
export type InvoiceFormat = 'THERMAL' | 'PDF' | 'DOTMATRIX';
export interface InvoiceOptions { format: InvoiceFormat; thermalMm: 58 | 80; dmCols: 80 | 96; dmPaper: '9.5x11' | '9.5x5.5' | '15x11'; copies: 1 | 2 | 3 }
export const DEFAULT_OPTIONS: InvoiceOptions = { format: 'THERMAL', thermalMm: 80, dmCols: 80, dmPaper: '9.5x11', copies: 1 };
export const COPY_LABELS = ['Asli', 'Pelanggan', 'Arsip'];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const dt = (s: string) => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
const padL = (s: string, n: number) => (s.length >= n ? s.slice(-n) : ' '.repeat(n - s.length) + s);
const num = (n: number) => Math.round(n).toLocaleString('id-ID');
const METHOD: Record<string, string> = { TUNAI: 'Tunai', QRIS: 'QRIS', TRANSFER: 'Transfer', PIUTANG: 'Piutang' };
export const statusLabel = (d: InvoiceData) => (d.status === 'VOID' ? 'VOID' : d.hasPiutang ? 'PIUTANG' : 'LUNAS');

/** Teks dot matrix: kolom tetap (80/96), huruf monospace, tanpa gambar. */
export function dotMatrixText(d: InvoiceData, cols: 80 | 96, copyLabel?: string): string {
  const W = cols, line = '-'.repeat(W), out: string[] = [];
  const center = (s: string) => ' '.repeat(Math.max(0, Math.floor((W - s.length) / 2))) + s;
  out.push(center((d.branch?.name ?? '2M Sembako').toUpperCase()));
  if (d.branch?.address) out.push(center(d.branch.address.slice(0, W)));
  if (d.branch?.phone) out.push(center(`Telp ${d.branch.phone}`));
  out.push(line);
  const right = [`No   : ${d.invoiceNo}`, `Tgl  : ${dt(d.createdAt)}`];
  out.push(pad(right[0]!, W - 24) + padL(copyLabel ? `[${copyLabel}]` : '', 24));
  out.push(right[1]!);
  out.push(`Kasir: ${d.cashier}   Pelanggan: ${d.customer?.name ?? 'Umum'}`);
  out.push(line);
  const wQty = 10, wPrice = 12, wSub = 14, wName = W - wQty - wPrice - wSub - 2;
  out.push(pad('Nama barang', wName) + ' ' + padL('Qty', wQty) + padL('Harga', wPrice) + padL('Jumlah', wSub) + ' ');
  out.push(line);
  for (const l of d.lines) {
    out.push(pad(l.name, wName) + ' ' + padL(`${l.qty} ${l.unitName}`, wQty) + padL(num(l.unitPrice), wPrice) + padL(num(l.qty * l.unitPrice), wSub));
  }
  out.push(line);
  const kv = (k: string, v: string) => out.push(padL(k, W - 16) + padL(v, 16));
  kv('Subtotal', num(d.subtotal));
  if (d.discount) kv('Diskon', '-' + num(d.discount));
  if (d.rounding) kv('Pembulatan', num(d.rounding));
  kv('TOTAL', num(d.total));
  for (const p of d.payments) kv(METHOD[p.method] ?? p.method, num(p.amount));
  if (d.change) kv('Kembali', num(d.change));
  out.push(line);
  out.push(`Status: ${statusLabel(d)}${d.dueDate ? `   Jatuh tempo: ${new Date(d.dueDate).toLocaleDateString('id-ID')}` : ''}`);
  out.push(center('Terima kasih sudah berbelanja'));
  return out.join('\n');
}

function thermalHTML(d: InvoiceData, mm: 58 | 80): string {
  const rows = d.lines.map((l) => `<div>${esc(l.name)}</div><div class="r">${l.qty} ${esc(l.unitName)} x ${num(l.unitPrice)} <b>${num(l.qty * l.unitPrice)}</b></div>`).join('');
  return `<div class="th" style="width:${mm - 6}mm"><div class="c"><b>${esc(d.branch?.name ?? '2M Sembako')}</b><br>${esc(d.branch?.address ?? '')}<br>${esc(d.branch?.phone ?? '')}</div><hr>
  <div>${esc(d.invoiceNo)}<br>${dt(d.createdAt)}<br>Kasir: ${esc(d.cashier)}${d.customer ? `<br>Pelanggan: ${esc(d.customer.name)}` : ''}</div><hr>${rows}<hr>
  <div class="r">Subtotal ${num(d.subtotal)}</div>${d.rounding ? `<div class="r">Pembulatan ${num(d.rounding)}</div>` : ''}<div class="r"><b>TOTAL ${rp(d.total)}</b></div>
  ${d.payments.map((p) => `<div class="r">${METHOD[p.method] ?? p.method} ${num(p.amount)}</div>`).join('')}${d.change ? `<div class="r">Kembali ${num(d.change)}</div>` : ''}<hr><div class="c">${statusLabel(d)}<br>Terima kasih</div></div>`;
}

function pdfHTML(d: InvoiceData): string {
  const rows = d.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td class="r">${l.qty} ${esc(l.unitName)}</td><td class="r">${num(l.unitPrice)}</td><td class="r">${num(l.qty * l.unitPrice)}</td></tr>`).join('');
  return `<div class="a4"><div class="top"><div><h1>${esc(d.branch?.name ?? '2M Sembako')}</h1><div>${esc(d.branch?.address ?? '')}</div><div>${esc(d.branch?.phone ?? '')}</div></div>
  <div class="r"><h2>INVOICE</h2><div>${esc(d.invoiceNo)}</div><div>${dt(d.createdAt)}</div><div class="badge">${statusLabel(d)}</div></div></div>
  <div class="kep"><b>Kepada:</b> ${esc(d.customer?.name ?? 'Pelanggan Umum')} ${d.customer?.phone ? `(${esc(d.customer.phone)})` : ''}${d.dueDate ? `<br><b>Jatuh tempo:</b> ${new Date(d.dueDate).toLocaleDateString('id-ID')}` : ''}</div>
  <table><thead><tr><th>No</th><th>Barang</th><th class="r">Qty</th><th class="r">Harga</th><th class="r">Jumlah</th></tr></thead><tbody>${rows}</tbody></table>
  <table class="sum"><tr><td>Subtotal</td><td class="r">${rp(d.subtotal)}</td></tr>${d.discount ? `<tr><td>Diskon</td><td class="r">-${rp(d.discount)}</td></tr>` : ''}${d.rounding ? `<tr><td>Pembulatan</td><td class="r">${rp(d.rounding)}</td></tr>` : ''}<tr><td><b>Total</b></td><td class="r"><b>${rp(d.total)}</b></td></tr>${d.payments.map((p) => `<tr><td>${METHOD[p.method] ?? p.method}</td><td class="r">${rp(p.amount)}</td></tr>`).join('')}</table>
  <div class="sign"><div>Hormat kami<br><br><br>( ${esc(d.cashier)} )</div><div>Penerima<br><br><br>( ................. )</div></div></div>`;
}

const CSS = `body{margin:0;font-family:system-ui,sans-serif;color:#111}.r{text-align:right}.c{text-align:center}
.th{font:11px/1.35 monospace;padding:3mm}hr{border:0;border-top:1px dashed #000;margin:4px 0}
.a4{padding:14mm;font-size:12px}.top{display:flex;justify-content:space-between}h1{margin:0;font-size:20px;color:#00349b}h2{margin:0}
.kep{margin:12px 0;padding:8px;background:#f3f6fc}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{padding:6px;border-bottom:1px solid #ddd;text-align:left}th.r,td.r{text-align:right}
.sum{width:50%;margin-left:auto}.badge{display:inline-block;border:2px solid #00349b;color:#00349b;padding:2px 10px;font-weight:800;margin-top:4px}.sign{display:flex;justify-content:space-around;margin-top:30px;text-align:center}
pre{margin:0;font:12px/1.25 "Courier New",monospace}.pg{page-break-after:always}`;

/** Halaman HTML siap cetak untuk format & opsi terpilih. */
export function invoiceDocument(d: InvoiceData, o: InvoiceOptions): string {
  let body: string, page = '';
  if (o.format === 'THERMAL') { body = thermalHTML(d, o.thermalMm); page = `@page{size:${o.thermalMm}mm auto;margin:0}`; }
  else if (o.format === 'PDF') { body = pdfHTML(d); page = '@page{size:A4;margin:0}'; }
  else {
    const [w, h] = o.dmPaper.split('x');
    page = `@page{size:${w}in ${h}in;margin:6mm}`;
    body = Array.from({ length: o.copies }, (_, i) => `<pre class="${i < o.copies - 1 ? 'pg' : ''}">${esc(dotMatrixText(d, o.dmCols, o.copies > 1 ? COPY_LABELS[i] : undefined))}</pre>`).join('');
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.invoiceNo)}</title><style>${page}${CSS}</style></head><body>${body}</body></html>`;
}
