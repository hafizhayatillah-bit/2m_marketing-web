import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bagianSorot, cariBarang, kataCari, normalisasi } from '../../web/src/lib/kiosk-cari';
import { idleDetikOf, ketikAngka, mmss, sisaDetik, statusIdle } from '../../web/src/lib/kiosk-ux-rules';
import { DEFAULT_STORE, idleDetikOf as idleApi, storeFor } from '../src/commerce/store-rules';
import { toKioskMode } from '../../web/src/lib/kiosk-mode';

const p = (name: string, category: string, available = 5) => ({ name, category, units: [{ available }] });
const katalog = [
  p('Gula Pasir 1 kg', 'Gula'),
  p('Beras Premium 5 kg', 'Beras'),
  p('Beras Medium 25 kg', 'Beras'),
  p('Minyak Goreng 2 L', 'Minyak'),
  p('Beras Pandan Wangi 5 kg', 'Beras', 0),
  p('Susu Kental Manis', 'Susu'),
];

test('cari: kotak kosong mengembalikan daftar apa adanya', () => {
  assert.equal(cariBarang(katalog, ''), katalog);
  assert.equal(cariBarang(katalog, '   '), katalog);
});

test('cari: "5 kg beras" ketemu "Beras … 5 kg" (urutan kata bebas)', () => {
  const r = cariBarang(katalog, '5 kg beras').map((x) => x.name);
  // "5" juga cocok di "25 kg", tapi kata berawalan "5" diurutkan lebih dulu, dan yang ada stok duluan
  assert.deepEqual(r, ['Beras Premium 5 kg', 'Beras Pandan Wangi 5 kg', 'Beras Medium 25 kg']);
});

test('cari: semua kata harus cocok, huruf besar dan aksen diabaikan', () => {
  assert.deepEqual(cariBarang(katalog, 'BERAS 25').map((x) => x.name), ['Beras Medium 25 kg']);
  assert.deepEqual(cariBarang(katalog, 'xyz'), []);
  assert.deepEqual(cariBarang(katalog, 'minyak').map((x) => x.name), ['Minyak Goreng 2 L']);
  assert.equal(normalisasi('  Café   Susu '), 'cafe susu');
  assert.deepEqual(kataCari('  a  b '), ['a', 'b']);
});

test('cari: cocok di kategori; nama diawali kata diurutkan lebih dulu', () => {
  const l = [p('Teh Gula Batu', 'Teh'), p('Gula Pasir', 'Gula'), p('Kopi', 'Gula Aren')];
  assert.deepEqual(cariBarang(l, 'gula').map((x) => x.name), ['Gula Pasir', 'Teh Gula Batu', 'Kopi']);
});

test('sorot: kata yang cocok ditebalkan, teks tersusun utuh kembali', () => {
  const parts = bagianSorot('Beras Premium 5 kg', '5 kg beras');
  assert.equal(parts.map((x) => x[0]).join(''), 'Beras Premium 5 kg');
  assert.deepEqual(parts.filter((x) => x[1]).map((x) => x[0]), ['Beras', '5', 'kg']);
  assert.deepEqual(bagianSorot('Susu', ''), [['Susu', false]]);
  assert.deepEqual(bagianSorot('Susu', 'x'), [['Susu', false]]);
  // aksen tidak menggeser posisi
  assert.deepEqual(bagianSorot('Café Susu', 'cafe').filter((x) => x[1]), [['Café', true]]);
});

test('keypad jumlah: ketukan pertama mengganti angka lama, lalu menambah', () => {
  let r = ketikAngka('3', true, '7', 50);
  assert.deepEqual(r, { nilai: '7', segar: false, terpotong: false });
  r = ketikAngka(r.nilai, r.segar, '2', 50);
  assert.equal(r.nilai, '50'); // 72 > 50 → dipotong ke stok
  assert.equal(r.terpotong, true);
});

test('keypad jumlah: dibatasi stok, nol dan hapus', () => {
  assert.deepEqual(ketikAngka('', false, '9', 4), { nilai: '4', segar: false, terpotong: true });
  assert.deepEqual(ketikAngka('4', true, '0', 10), { nilai: '', segar: false, terpotong: false });
  assert.deepEqual(ketikAngka('12', false, 'hapus', 50), { nilai: '1', segar: false, terpotong: false });
  assert.deepEqual(ketikAngka('1', false, 'hapus', 50), { nilai: '', segar: false, terpotong: false });
  assert.deepEqual(ketikAngka('1', false, '5', 50), { nilai: '15', segar: false, terpotong: false });
  assert.equal(ketikAngka('', true, '5', 0).nilai, ''); // stok 0: tidak bisa
});

test('idle: aktif → peringatan 15 detik → habis', () => {
  assert.deepEqual(statusIdle(0, 90), { fase: 'aktif', sisa: 0 });
  assert.deepEqual(statusIdle(89_999, 90), { fase: 'aktif', sisa: 0 });
  assert.deepEqual(statusIdle(90_000, 90), { fase: 'peringatan', sisa: 15 });
  assert.deepEqual(statusIdle(95_000, 90), { fase: 'peringatan', sisa: 10 });
  assert.deepEqual(statusIdle(104_999, 90), { fase: 'peringatan', sisa: 1 });
  assert.deepEqual(statusIdle(105_000, 90), { fase: 'habis', sisa: 0 });
  assert.deepEqual(statusIdle(40_000, 30), { fase: 'peringatan', sisa: 5 });
});

test('idleDetik: bawaan 90, dibatasi 30–600, sama di API dan web', () => {
  for (const f of [idleDetikOf, idleApi]) {
    assert.equal(f(undefined), 90);
    assert.equal(f('abc'), 90);
    assert.equal(f(''), 90);
    assert.equal(f(NaN), 90);
    assert.equal(f(5), 30);
    assert.equal(f(99999), 600);
    assert.equal(f(120.4), 120);
    assert.equal(f('45'), 45);
  }
  assert.equal(DEFAULT_STORE.idleDetik, 90);
  assert.equal(storeFor({}, 'x').idleDetik, 90);
  assert.equal(storeFor({ branches: { x: { idleDetik: 200 } } }, 'x').idleDetik, 200);
  assert.equal(storeFor({ branches: { x: { idleDetik: 200 } } }, 'y').idleDetik, 90);
  assert.equal(storeFor({ branches: { x: { idleDetik: 1 } } }, 'x').idleDetik, 30);
  assert.equal(toKioskMode({}).idleDetik, 90);
  assert.equal(toKioskMode({ idleDetik: 120 }).idleDetik, 120);
});

test('hitung mundur bayar', () => {
  const now = Date.parse('2026-12-04T10:00:00Z');
  assert.equal(sisaDetik('2026-12-04T10:10:00Z', now), 600);
  assert.equal(sisaDetik('2026-12-04T10:00:00.400Z', now), 1);
  assert.equal(sisaDetik('2026-12-04T09:00:00Z', now), 0);
  assert.equal(sisaDetik(null, now), 0);
  assert.equal(sisaDetik('bukan tanggal', now), 0);
  assert.equal(mmss(600), '10:00');
  assert.equal(mmss(65), '1:05');
  assert.equal(mmss(-3), '0:00');
});
