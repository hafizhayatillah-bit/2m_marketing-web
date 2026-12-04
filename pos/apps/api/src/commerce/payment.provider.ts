import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { mapMidtrans, verifyMidtransSignature, type PayState } from './commerce-rules';

export interface QrisResult { providerRef: string; qrUrl?: string; qrString?: string; expiresAt: Date }

/** Penyedia pembayaran QRIS. */
export interface PaymentProvider {
  readonly name: string;
  createQris(a: { orderRef: string; amount: number; expiryMinutes: number }): Promise<QrisResult>;
  status(orderRef: string, providerRef?: string | null): Promise<PayState>;
  /** Cek kunci API: true = diterima gateway. */
  verifyKey(): Promise<boolean>;
}

/** Konfigurasi gateway disimpan di Global Settings (key `payment_gateway`), diisi dari menu Kiosk › Pengaturan Kiosk & Pembayaran. */
export interface GatewayConfig {
  provider: 'manual' | 'midtrans' | 'xendit';
  midtrans: { serverKey: string; clientKey: string; env: 'sandbox' | 'production' };
  xendit: { secretKey: string; callbackToken: string };
  manualQrisUrl: string;
}
export const EMPTY_GATEWAY: GatewayConfig = { provider: 'manual', midtrans: { serverKey: '', clientKey: '', env: 'sandbox' }, xendit: { secretKey: '', callbackToken: '' }, manualQrisUrl: '' };

/** Gambar QR dari qr_string (dipakai bila gateway tidak memberi URL gambar). */
const qrImage = (s?: string) => (s ? QRCode.toDataURL(s, { margin: 1, width: 320 }) : Promise.resolve(undefined));

class MidtransProvider implements PaymentProvider {
  readonly name = 'midtrans';
  private readonly log = new Logger('Midtrans');
  constructor(private readonly serverKey: string, private readonly base: string) {}
  private auth() { return `Basic ${Buffer.from(`${this.serverKey}:`).toString('base64')}`; }

  async createQris(a: { orderRef: string; amount: number; expiryMinutes: number }): Promise<QrisResult> {
    const res = await fetch(`${this.base}/v2/charge`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: this.auth() },
      body: JSON.stringify({ payment_type: 'qris', transaction_details: { order_id: a.orderRef, gross_amount: a.amount }, qris: { acquirer: 'gopay' }, custom_expiry: { expiry_duration: a.expiryMinutes, unit: 'minute' } }),
    });
    const j = (await res.json().catch(() => ({}))) as { status_code?: string; status_message?: string; transaction_id?: string; qr_string?: string; actions?: { name: string; url: string }[] };
    if (!res.ok || !['200', '201'].includes(String(j.status_code))) {
      this.log.error(`Gagal membuat QRIS: ${j.status_code} ${j.status_message}`);
      throw new BadRequestException('Pembayaran QRIS belum bisa dibuat. Coba lagi sebentar.');
    }
    const qr = j.actions?.find((x) => x.name === 'generate-qr-code-v2') ?? j.actions?.find((x) => x.name === 'generate-qr-code');
    return { providerRef: j.transaction_id ?? a.orderRef, qrUrl: qr?.url ?? (await qrImage(j.qr_string)), qrString: j.qr_string, expiresAt: new Date(Date.now() + a.expiryMinutes * 60_000) };
  }
  async status(orderRef: string): Promise<PayState> {
    const res = await fetch(`${this.base}/v2/${encodeURIComponent(orderRef)}/status`, { headers: { Accept: 'application/json', Authorization: this.auth() } });
    const j = (await res.json().catch(() => ({}))) as { transaction_status?: string; fraud_status?: string };
    return mapMidtrans(j.transaction_status ?? 'pending', j.fraud_status);
  }
  async verifyKey() {
    const res = await fetch(`${this.base}/v2/cek-kunci-2m/status`, { headers: { Accept: 'application/json', Authorization: this.auth() } });
    const j = (await res.json().catch(() => ({}))) as { status_code?: string };
    return String(j.status_code) !== '401' && res.status !== 401;
  }
}

/** Xendit QR Codes API (QRIS dinamis). Status dicek dari daftar pembayaran QR; webhook `qr.payment` hanya memicu cek ulang. */
class XenditProvider implements PaymentProvider {
  readonly name = 'xendit';
  private readonly log = new Logger('Xendit');
  private readonly base = 'https://api.xendit.co';
  constructor(private readonly secretKey: string) {}
  private h() { return { Accept: 'application/json', 'Content-Type': 'application/json', 'api-version': '2022-07-31', Authorization: `Basic ${Buffer.from(`${this.secretKey}:`).toString('base64')}` }; }

  async createQris(a: { orderRef: string; amount: number; expiryMinutes: number }): Promise<QrisResult> {
    const expiresAt = new Date(Date.now() + a.expiryMinutes * 60_000);
    const res = await fetch(`${this.base}/qr_codes`, { method: 'POST', headers: this.h(), body: JSON.stringify({ reference_id: a.orderRef, type: 'DYNAMIC', currency: 'IDR', amount: a.amount, expires_at: expiresAt.toISOString() }) });
    const j = (await res.json().catch(() => ({}))) as { id?: string; qr_string?: string; error_code?: string; message?: string };
    if (!res.ok || !j.id) {
      this.log.error(`Gagal membuat QRIS: ${j.error_code} ${j.message}`);
      throw new BadRequestException('Pembayaran QRIS belum bisa dibuat. Coba lagi sebentar.');
    }
    return { providerRef: j.id, qrString: j.qr_string, qrUrl: await qrImage(j.qr_string), expiresAt };
  }
  async status(_orderRef: string, providerRef?: string | null): Promise<PayState> {
    if (!providerRef) return 'PENDING';
    const res = await fetch(`${this.base}/qr_codes/${encodeURIComponent(providerRef)}/payments`, { headers: this.h() });
    const j = (await res.json().catch(() => ({}))) as { data?: { status?: string }[] };
    if (j.data?.some((p) => p.status === 'SUCCEEDED')) return 'PAID';
    const q = await fetch(`${this.base}/qr_codes/${encodeURIComponent(providerRef)}`, { headers: this.h() });
    const s = (await q.json().catch(() => ({}))) as { status?: string };
    return s.status === 'INACTIVE' ? 'EXPIRED' : 'PENDING';
  }
  async verifyKey() {
    const res = await fetch(`${this.base}/qr_codes/qr_cek-kunci-2m`, { headers: this.h() });
    return res.status !== 401 && res.status !== 403;
  }
}

/** Mode manual: tidak memanggil gateway. Staf mengonfirmasi pembayaran di back office (Pesanan Masuk). */
class ManualProvider implements PaymentProvider {
  readonly name = 'manual';
  constructor(private readonly img: string) {}
  async createQris(a: { expiryMinutes: number; orderRef: string }): Promise<QrisResult> {
    return { providerRef: a.orderRef, qrUrl: this.img || undefined, expiresAt: new Date(Date.now() + a.expiryMinutes * 60_000) };
  }
  async status(): Promise<PayState> { return 'PENDING'; }
  async verifyKey() { return true; }
}

@Injectable()
export class PaymentFactory {
  constructor(private readonly prisma: PrismaService) {}

  /** Konfigurasi aktif: dari Pengaturan Kiosk & Pembayaran; bila kosong, dari .env (PAYMENT_PROVIDER, MIDTRANS_*, XENDIT_*). */
  async config(): Promise<GatewayConfig> {
    const row = await this.prisma.setting.findUnique({ where: { key: 'payment_gateway' } });
    const v = (row?.value ?? {}) as Partial<GatewayConfig>;
    const env = process.env;
    return {
      provider: (v.provider ?? (env.PAYMENT_PROVIDER as GatewayConfig['provider']) ?? 'manual'),
      midtrans: { serverKey: v.midtrans?.serverKey || env.MIDTRANS_SERVER_KEY || '', clientKey: v.midtrans?.clientKey || env.MIDTRANS_CLIENT_KEY || '', env: v.midtrans?.env ?? (env.MIDTRANS_ENV === 'production' ? 'production' : 'sandbox') },
      xendit: { secretKey: v.xendit?.secretKey || env.XENDIT_SECRET_KEY || '', callbackToken: v.xendit?.callbackToken || env.XENDIT_CALLBACK_TOKEN || '' },
      manualQrisUrl: v.manualQrisUrl || env.MANUAL_QRIS_IMAGE_URL || '',
    };
  }

  build(c: GatewayConfig, kind = c.provider): PaymentProvider {
    if (kind === 'midtrans') {
      if (!c.midtrans.serverKey) throw new BadRequestException('Server Key Midtrans belum diisi di Kiosk › Pengaturan Kiosk & Pembayaran');
      return new MidtransProvider(c.midtrans.serverKey, c.midtrans.env === 'production' ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com');
    }
    if (kind === 'xendit') {
      if (!c.xendit.secretKey) throw new BadRequestException('Secret Key Xendit belum diisi di Kiosk › Pengaturan Kiosk & Pembayaran');
      return new XenditProvider(c.xendit.secretKey);
    }
    return new ManualProvider(c.manualQrisUrl);
  }

  async get(): Promise<PaymentProvider> { return this.build(await this.config()); }

  async verifyMidtrans(body: Record<string, string>): Promise<boolean> {
    const key = (await this.config()).midtrans.serverKey;
    return !!key && verifyMidtransSignature(body, key);
  }

  async verifyXendit(token?: string): Promise<boolean> {
    const want = (await this.config()).xendit.callbackToken;
    if (!want || !token) return false;
    const a = Buffer.from(want), b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
