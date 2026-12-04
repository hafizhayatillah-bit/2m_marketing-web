import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dotMatrixText, invoiceDocument, DEFAULT_OPTIONS, type InvoiceData } from '../../web/src/lib/invoice';

const d: InvoiceData = {
  invoiceNo: 'INV-1', createdAt: '2026-11-26T05:00:00Z', status: 'SELESAI', branch: { name: '2M Sembako - Tambun', address: 'Jl Tambun', phone: '0812' },
  customer: null, cashier: 'Kasir', dueDate: null,
  lines: [{ name: 'Beras Premium 5 Kg dengan nama yang sangat panjang sekali untuk uji potong', unitName: 'Kg', qty: 2, unitPrice: 14000 }],
  subtotal: 28000, discount: 0, rounding: 0, total: 28000, paid: 30000, change: 2000, payments: [{ method: 'TUNAI', amount: 30000 }], hasPiutang: false,
};

test('dot matrix tidak melebihi lebar kolom', () => {
  for (const c of [80, 96] as const) assert.ok(Math.max(...dotMatrixText(d, c, 'Asli').split('\n').map((l) => l.length)) <= c);
});
test('status LUNAS / PIUTANG / VOID', () => {
  assert.match(dotMatrixText(d, 80), /LUNAS/);
  assert.match(dotMatrixText({ ...d, hasPiutang: true }, 80), /PIUTANG/);
  assert.match(dotMatrixText({ ...d, status: 'VOID' }, 80), /VOID/);
});
test('rangkap 3 menghasilkan 3 halaman berlabel', () => {
  const html = invoiceDocument(d, { ...DEFAULT_OPTIONS, format: 'DOTMATRIX', copies: 3 });
  assert.equal((html.match(/<pre/g) ?? []).length, 3);
  assert.match(html, /\[Arsip\]/);
});
