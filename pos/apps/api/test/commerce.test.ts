import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canOrder, deliveryFee, distanceKm, mapMidtrans, midtransSignature, nearestBranch, needsRefund, newPairCode, pairAttempt, verifyMidtransSignature } from '../src/commerce/commerce-rules';

test('jarak dan cabang terdekat dalam radius', () => {
  const bekasi = { lat: -6.2349, lng: 106.9896 }, jakarta = { lat: -6.2088, lng: 106.8456 };
  const km = distanceKm(bekasi, jakarta);
  assert.ok(km > 14 && km < 18, `km=${km}`);
  const bs = [
    { id: 'a', lat: -6.2349, lng: 106.9896, radiusKm: 12 },
    { id: 'b', lat: -6.40, lng: 106.99, radiusKm: 12 },
    { id: 'c', lat: null, lng: null, radiusKm: 12 },
    { id: 'd', lat: -6.2349, lng: 106.9896, radiusKm: 12, ecomEnabled: false },
  ];
  assert.equal(nearestBranch(bs, { lat: -6.236, lng: 106.99 })?.branch.id, 'a');
  assert.equal(nearestBranch(bs, { lat: -7.5, lng: 110 }), null);
  assert.equal(nearestBranch(bs, jakarta), null);
});
test('kode pairing 6 digit & kunci 30 detik setelah 5 salah', () => {
  assert.match(newPairCode(), /^\d{6}$/);
  let s = { fails: 0, lockedUntil: 0 }; const t = 1_000_000;
  for (let i = 0; i < 4; i++) s = pairAttempt(s, false, t).state;
  assert.equal(s.fails, 4);
  s = pairAttempt(s, false, t).state;
  assert.equal(s.lockedUntil, t + 30_000);
  const r = pairAttempt(s, true, t + 10_000);
  assert.equal(r.allowed, false);
  assert.equal(r.waitSeconds, 20);
  assert.equal(pairAttempt(s, true, t + 31_000).allowed, true);
});
test('tanda tangan Midtrans', () => {
  const sig = midtransSignature('ORD-1', '200', '27500.00', 'SB-Mid-server-xyz');
  assert.equal(sig.length, 128);
  assert.equal(verifyMidtransSignature({ order_id: 'ORD-1', status_code: '200', gross_amount: '27500.00', signature_key: sig }, 'SB-Mid-server-xyz'), true);
  assert.equal(verifyMidtransSignature({ order_id: 'ORD-1', status_code: '200', gross_amount: '99999.00', signature_key: sig }, 'SB-Mid-server-xyz'), false);
  assert.equal(verifyMidtransSignature({ order_id: 'ORD-1' }, 'k'), false);
});
test('status pembayaran', () => {
  assert.equal(mapMidtrans('settlement', 'accept'), 'PAID');
  assert.equal(mapMidtrans('settlement', 'challenge'), 'PENDING');
  assert.equal(mapMidtrans('pending'), 'PENDING');
  assert.equal(mapMidtrans('expire'), 'EXPIRED');
  assert.equal(mapMidtrans('deny'), 'FAILED');
});
test('alur pesanan, refund, ongkir', () => {
  assert.equal(canOrder('MENUNGGU_BAYAR', 'DIBAYAR'), true);
  assert.equal(canOrder('DIBAYAR', 'SELESAI'), false);
  assert.equal(canOrder('DISIAPKAN', 'DIKIRIM'), true);
  assert.equal(needsRefund('DIBAYAR', 'BATAL'), true);
  assert.equal(needsRefund('MENUNGGU_BAYAR', 'BATAL'), false);
  assert.equal(deliveryFee('AMBIL', 10000, 10000, 100000), 0);
  assert.equal(deliveryFee('ANTAR', 50000, 10000, 100000), 10000);
  assert.equal(deliveryFee('ANTAR', 100000, 10000, 100000), 0);
});
