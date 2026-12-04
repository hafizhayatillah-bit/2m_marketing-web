import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ketuk, ringkasBarang, sisaSesi, TAP_GEAR, TAP_GEAR_MS, TAP_LOGO, TAP_LOGO_MS } from '../../web/src/lib/kiosk-staff-rules';

test('logo di-tap 5× dalam 3 detik → keypad PIN; tap lambat tidak dihitung', () => {
  let r: number[] = [];
  for (let i = 0; i < 4; i++) { const k = ketuk(r, i * 500, TAP_LOGO, TAP_LOGO_MS); assert.equal(k.cukup, false); r = k.riwayat; }
  const k5 = ketuk(r, 2000, TAP_LOGO, TAP_LOGO_MS);
  assert.equal(k5.cukup, true);
  assert.deepEqual(k5.riwayat, []);
  // pelanggan mengetuk logo sesekali: tidak pernah terbuka
  let s: number[] = [];
  for (let i = 0; i < 20; i++) { const k = ketuk(s, i * 1000, TAP_LOGO, TAP_LOGO_MS); assert.equal(k.cukup, false); s = k.riwayat; }
});

test('tombol ⚙ 7× dalam 5 detik → keypad lepas pairing', () => {
  let r: number[] = [];
  for (let i = 0; i < 6; i++) r = ketuk(r, i * 300, TAP_GEAR, TAP_GEAR_MS).riwayat;
  assert.equal(ketuk(r, 1900, TAP_GEAR, TAP_GEAR_MS).cukup, true);
  assert.equal(ketuk(r, 1900 + TAP_GEAR_MS, TAP_GEAR, TAP_GEAR_MS).cukup, false);
});

test('sisa sesi staf & ringkasan barang', () => {
  const exp = new Date(5 * 60_000).toISOString();
  assert.equal(sisaSesi(exp, 0), '5:00');
  assert.equal(sisaSesi(exp, 4 * 60_000 + 51_000), '0:09');
  assert.equal(sisaSesi(exp, 6 * 60_000), '0:00');
  assert.equal(ringkasBarang([{ name: 'Beras 5 kg', qty: 2 }, { qty: 1 }]), '2× Beras 5 kg, 1× Barang');
  assert.equal(ringkasBarang(undefined), '');
});
