import { BadRequestException, Body, ForbiddenException, Controller, Get, Headers, HttpCode, Ip, Module, OnModuleDestroy, OnModuleInit, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import QRCode from 'qrcode';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser, Public, Roles } from '../common/decorators';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { StockModule } from '../stock/stock.module';
import { PrismaService } from '../prisma/prisma.service';
import { CommerceService } from './commerce.service';
import { PaymentFactory } from './payment.provider';
import { canChangeSwalayan, swalayanChanges } from './store-rules';
import { KioskStaffService } from './kiosk-staff.service';
import { ShopOpenGuard } from './shop-guard';

const id = z.string().min(1);
const line = z.object({ productId: id, unitName: z.string().min(1), qty: z.number().int().positive().max(9999) });
const kioskOrder = z.object({ clientKey: z.string().uuid(), lines: z.array(line).min(1).max(100) });
const shopOrder = z.object({
  clientKey: z.string().uuid(), branchId: id, lines: z.array(line).min(1).max(100),
  fulfilment: z.enum(['AMBIL', 'ANTAR']).default('AMBIL'),
  customerName: z.string().trim().min(1).max(100), customerPhone: z.string().trim().regex(/^\d{8,15}$/, 'Nomor HP 8-15 digit'),
  address: z.string().trim().max(300).optional(), zoneId: z.string().max(40).optional(),
});
const gatewaySchema = z.object({
  provider: z.enum(['manual', 'midtrans', 'xendit']),
  midtrans: z.object({ serverKey: z.string().max(200), clientKey: z.string().max(200), env: z.enum(['sandbox', 'production']) }).partial().optional(),
  xendit: z.object({ secretKey: z.string().max(200), callbackToken: z.string().max(200) }).partial().optional(),
  manualQrisUrl: z.string().max(1_500_000).optional(), // URL gambar atau gambar yang diupload (data URL)
});
const catSchema = z.object({ online: z.boolean().optional(), kiosk: z.boolean().optional(), title: z.string().max(120).optional(), desc: z.string().max(300).optional() });
const pairSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Kode 6 digit') });
const deviceSchema = z.object({ branchId: id, name: z.string().trim().min(1).max(60) });
const activeSchema = z.object({ isActive: z.boolean() });
const moveSchema = z.object({ to: z.enum(['DISIAPKAN', 'SIAP_DIAMBIL', 'DIKIRIM', 'SELESAI', 'BATAL']), note: z.string().max(300).optional() });
const geoSchema = z.object({ radiusKm: z.number().min(0).max(500).optional(), lat: z.number().min(-90).max(90).nullable().optional(), lng: z.number().min(-180).max(180).nullable().optional(), ecomEnabled: z.boolean().optional() });

/** Kiosk: dipanggil perangkat yang sudah dipasangkan (header x-kiosk-token). */
@Public()
@Controller('kiosk')
export class KioskController {
  constructor(private readonly c: CommerceService) {}
  @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Post('pair') @HttpCode(200)
  pair(@Ip() ip: string, @Body(new ZodPipe(pairSchema)) b: z.infer<typeof pairSchema>) { return this.c.pair(ip, b.code); }
  /** Mode kiosk cabang perangkat ini: `{ swalayan, branchName, storeName, cetakStruk, paperMm, branchAddress, branchPhone }`. */
  @Get('config') config(@Headers('x-kiosk-token') t: string) { return this.c.kioskConfig(t); }
  /** Sinyal hidup tiap 60 detik: memperbarui `lastSeenAt` supaya kiosk yang diam tetap terlihat Online. */
  @Post('ping') @HttpCode(200) ping(@Headers('x-kiosk-token') t: string) { return this.c.kioskPing(t); }
  @Get('catalog') async catalog(@Headers('x-kiosk-token') t: string, @Query('q') q?: string) { const d = await this.c.deviceFromToken(t); return this.c.catalog(d.branchId, 'KIOSK', q); }
  @Post('orders') async order(@Headers('x-kiosk-token') t: string, @Body(new ZodPipe(kioskOrder)) b: z.infer<typeof kioskOrder>) {
    const d = await this.c.deviceFromToken(t);
    return this.c.createOrder({ channel: 'KIOSK', branchId: d.branchId, deviceId: d.id, ...b });
  }
  @Get('orders/:number') async status(@Headers('x-kiosk-token') t: string, @Param('number') n: string) { await this.c.deviceFromToken(t); return this.c.refresh(n); }
}

const pinBody = z.object({ pin: z.string().regex(/^\d{4,8}$/, 'PIN 4–8 angka') });

/**
 * Panel staf di kiosk swalayan (WP-08). Header `x-kiosk-token` (perangkat) + `x-kiosk-staff` (sesi 5 menit dari PIN).
 * `unpair` berlaku di semua cabang: lepas pairing pakai PIN Kepala Cabang / Superadmin.
 */
@Public()
@Controller('kiosk/staff')
export class KioskStaffController {
  constructor(private readonly s: KioskStaffService) {}
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('login') @HttpCode(200)
  login(@Headers('x-kiosk-token') t: string, @Body(new ZodPipe(pinBody)) b: z.infer<typeof pinBody>) { return this.s.login(t, b.pin); }
  @Post('logout') @HttpCode(200) logout(@Headers('x-kiosk-staff') st: string) { return this.s.logout(st); }
  @Get('orders') orders(@Headers('x-kiosk-token') t: string, @Headers('x-kiosk-staff') st: string) { return this.s.orders(t, st); }
  @Post('orders/:id/confirm') @HttpCode(200)
  confirm(@Headers('x-kiosk-token') t: string, @Headers('x-kiosk-staff') st: string, @Param('id') i: string) { return this.s.confirm(t, st, i); }
  @Post('orders/:id/cancel') @HttpCode(200)
  cancel(@Headers('x-kiosk-token') t: string, @Headers('x-kiosk-staff') st: string, @Param('id') i: string) { return this.s.cancel(t, st, i); }
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('unpair') @HttpCode(200)
  unpair(@Headers('x-kiosk-token') t: string, @Body(new ZodPipe(pinBody)) b: z.infer<typeof pinBody>) { return this.s.unpair(t, b.pin); }
}

/** Toko online bawaan (publik). Mati bawaannya: 404 selama `shop_enabled` mati (WP-10). */
@Public()
@UseGuards(ShopOpenGuard)
@Controller('shop')
export class ShopController {
  constructor(private readonly c: CommerceService) {}
  @Get('nearest') async nearest(@Query('lat') lat: string, @Query('lng') lng: string) {
    const r = await this.c.nearest(Number(lat), Number(lng));
    return r ?? { branchId: null };
  }
  @Get('catalog') catalog(@Query('branchId') branchId: string, @Query('q') q?: string) { return this.c.catalog(branchId, 'ONLINE', q); }
  @Get('settings') async settings(@Query('branchId') b?: string) { const s = await this.c.settings(b); return { enabled: s.enabled, flat: s.flat, freeAbove: s.freeAbove, store: s.store, zones: s.zones, banners: s.banners }; }
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('orders')
  order(@Body(new ZodPipe(shopOrder)) b: z.infer<typeof shopOrder>) { return this.c.createOrder({ channel: 'ONLINE', ...b }); }
  @Get('orders/:number') track(@Param('number') n: string, @Query('phone') phone: string) { return this.c.track(n, phone ?? ''); }
}

/** Webhook gateway: publik, dilindungi tanda tangan. Daftarkan URL ini di dashboard Midtrans. */
@Public()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly c: CommerceService) {}
  @Post('webhook/midtrans') @HttpCode(200)
  midtrans(@Body() body: Record<string, string>) { return this.c.midtransWebhook(body); }
  @Post('webhook/xendit') @HttpCode(200)
  xendit(@Headers('x-callback-token') t: string | undefined, @Body() body: { data?: { reference_id?: string }; reference_id?: string }) { return this.c.xenditWebhook(t, body); }
}

/** Back office. */
@Controller('commerce')
export class CommerceAdminController {
  constructor(private readonly c: CommerceService, private readonly prisma: PrismaService, private readonly pay: PaymentFactory) {}
  // WP-12: perangkat kiosk (daftar, tambah, kode pairing, aktif/nonaktif, ubah, hapus) khusus Superadmin, sama dengan
  // menu "Perangkat Kiosk". Sebelumnya API juga menerima Kepala Cabang walau menunya tersembunyi.
  @Roles('SUPERADMIN') @Get('devices') devices(@CurrentUser() u: SessionUser, @Query('branchId') b?: string) { return this.c.listDevices(u, b); }
  @Roles('SUPERADMIN') @Post('devices')
  addDevice(@CurrentUser() u: SessionUser, @Body(new ZodPipe(deviceSchema)) b: z.infer<typeof deviceSchema>) { return this.c.createDevice(u, b.branchId, b.name); }
  @Roles('SUPERADMIN') @Post('devices/:id/code') code(@CurrentUser() u: SessionUser, @Param('id') i: string) { return this.c.newCode(u, i); }
  @Roles('SUPERADMIN') @Patch('devices/:id')
  active(@CurrentUser() u: SessionUser, @Param('id') i: string, @Body(new ZodPipe(activeSchema)) b: z.infer<typeof activeSchema>) { return this.c.setDeviceActive(u, i, b.isActive); }

  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Get('orders') orders(@CurrentUser() u: SessionUser, @Query('branchId') b?: string, @Query('status') s?: string) { return this.c.listOrders(u, b || undefined, s); }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Post('orders/:id/edit') editOrder(@CurrentUser() u: SessionUser, @Param('id') i: string, @Body() b: { address?: string; note?: string }) { return this.c.editOrder(u, i, { address: typeof b?.address === 'string' ? b.address.slice(0, 300) : undefined, note: typeof b?.note === 'string' ? b.note.slice(0, 300) : undefined }); }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Post('orders/:id/delete') delOrder(@CurrentUser() u: SessionUser, @Param('id') i: string) { return this.c.deleteOrder(u, i); }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Post('orders/:id/refunded') refunded(@CurrentUser() u: SessionUser, @Param('id') i: string) { return this.c.refundDone(u, i); }
  @Roles('SUPERADMIN') @Post('devices/:id/delete') delDevice(@CurrentUser() u: SessionUser, @Param('id') i: string) { return this.c.deleteDevice(u, i); }
  @Roles('SUPERADMIN') @Post('devices/:id/rename') renDevice(@CurrentUser() u: SessionUser, @Param('id') i: string, @Body() b: { name?: string; branchId?: string; paperMm?: number | string }) { return this.c.renameDevice(u, i, { name: typeof b?.name === 'string' ? b.name.trim().slice(0, 60) : undefined, branchId: typeof b?.branchId === 'string' ? b.branchId : undefined, paperMm: b?.paperMm === undefined || b.paperMm === '' ? undefined : Number(b.paperMm) }); }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Patch('orders/:id')
  move(@CurrentUser() u: SessionUser, @Param('id') i: string, @Body(new ZodPipe(moveSchema)) b: z.infer<typeof moveSchema>) { return this.c.moveOrder(u, i, b.to, b.note); }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Post('orders/:id/confirm-payment') confirm(@CurrentUser() u: SessionUser, @Param('id') i: string) { return this.c.confirmManual(u, i); }

  /** Info pembayaran untuk halaman pengaturan (tanpa menampilkan kunci). */
  /** Koneksi payment gateway (Kiosk › Pengaturan Kiosk & Pembayaran). Kunci rahasia tidak pernah dikirim balik utuh. */
  @Roles('SUPERADMIN') @Get('payment-config') async payCfg() {
    const c = await this.pay.config();
    const mask = (v: string) => (v ? `${v.slice(0, 6)}••••${v.slice(-4)}` : '');
    return {
      provider: c.provider, manualQrisUrl: c.manualQrisUrl,
      midtrans: { env: c.midtrans.env, serverKey: mask(c.midtrans.serverKey), clientKey: c.midtrans.clientKey, serverKeySet: !!c.midtrans.serverKey },
      xendit: { secretKey: mask(c.xendit.secretKey), secretKeySet: !!c.xendit.secretKey, callbackTokenSet: !!c.xendit.callbackToken },
      webhooks: { midtrans: '/api/payments/webhook/midtrans', xendit: '/api/payments/webhook/xendit' },
    };
  }
  @Roles('SUPERADMIN') @Patch('payment-config') async savePayCfg(@CurrentUser() u: SessionUser, @Body(new ZodPipe(gatewaySchema)) b: z.infer<typeof gatewaySchema>) {
    const cur = await this.pay.config();
    // Kolom kunci yang dikosongkan / masih bertanda •••• = tidak diubah.
    const keep = (nv: string | undefined, old: string) => (nv === undefined || nv.includes('••••') ? old : nv.trim());
    const next = {
      provider: b.provider,
      manualQrisUrl: b.manualQrisUrl ?? cur.manualQrisUrl,
      midtrans: { serverKey: keep(b.midtrans?.serverKey, cur.midtrans.serverKey), clientKey: keep(b.midtrans?.clientKey, cur.midtrans.clientKey), env: b.midtrans?.env ?? cur.midtrans.env },
      xendit: { secretKey: keep(b.xendit?.secretKey, cur.xendit.secretKey), callbackToken: keep(b.xendit?.callbackToken, cur.xendit.callbackToken) },
    };
    await this.prisma.setting.upsert({ where: { key: 'payment_gateway' }, update: { value: next as never }, create: { key: 'payment_gateway', label: 'Payment gateway', group: 'Sistem', type: 'json', value: next as never, description: 'Diatur dari Pengaturan Kiosk & Pembayaran.' } });
    await this.prisma.auditLog.create({ data: { action: 'payment.config', userId: u.id, entity: 'Setting', entityId: 'payment_gateway', data: { provider: next.provider } as never } }).catch(() => undefined);
    return this.payCfg();
  }
  /** Tes kunci API ke gateway yang dipilih (tidak membuat transaksi). */
  @Roles('SUPERADMIN') @Post('payment-config/test') @HttpCode(200) async testPay(@Body() b: { provider?: 'manual' | 'midtrans' | 'xendit' }) {
    const c = await this.pay.config();
    try { const ok = await this.pay.build(c, b.provider ?? c.provider).verifyKey(); return { ok, message: ok ? 'Kunci diterima gateway' : 'Kunci ditolak gateway (401). Periksa kunci dan mode sandbox/production.' }; }
    catch (e) { return { ok: false, message: (e as Error).message }; }
  }

  /** Katalog online/kiosk per produk. */
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Get('catalog') async catalogCfg() { return (await this.prisma.setting.findUnique({ where: { key: 'shop_catalog' } }))?.value ?? {}; }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Patch('catalog/:productId') async catalogSet(@Param('productId') pid: string, @Body(new ZodPipe(catSchema)) b: z.infer<typeof catSchema>) {
    const row = await this.prisma.setting.findUnique({ where: { key: 'shop_catalog' } });
    const all = { ...((row?.value ?? {}) as Record<string, object>) };
    all[pid] = { ...(all[pid] ?? {}), ...b };
    await this.prisma.setting.upsert({ where: { key: 'shop_catalog' }, update: { value: all as never }, create: { key: 'shop_catalog', label: 'Katalog online', group: 'Sistem', type: 'json', value: all as never, description: 'Diatur dari Katalog Kiosk.' } });
    return all[pid];
  }
  /** Pengaturan toko per cabang + zona ongkir + banner. */
  @Roles('SUPERADMIN') @Get('store') async storeCfg() {
    const rows = await this.prisma.setting.findMany({ where: { key: { in: ['shop_store', 'shop_banners'] } } });
    const m = new Map(rows.map((r) => [r.key, r.value]));
    return { store: m.get('shop_store') ?? { branches: {}, zones: [] }, banners: m.get('shop_banners') ?? [] };
  }
  @Roles('SUPERADMIN') @Patch('store') async storeSave(@CurrentUser() u: SessionUser, @Body() b: { store?: unknown; banners?: unknown }) {
    // Sakelar kiosk swalayan: dicek di server (bukan cuma disembunyikan di UI) dan dicatat di audit log.
    const prev = b.store === undefined ? undefined : (await this.prisma.setting.findUnique({ where: { key: 'shop_store' } }))?.value;
    const changes = b.store === undefined ? [] : swalayanChanges(prev, b.store);
    if (changes.length && !canChangeSwalayan(u.role)) throw new ForbiddenException('Hanya Superadmin yang boleh mengubah kiosk swalayan');
    for (const [key, value, label] of [['shop_store', b.store, 'Toko per cabang'], ['shop_banners', b.banners, 'Banner promo']] as const) {
      if (value === undefined) continue;
      await this.prisma.setting.upsert({ where: { key }, update: { value: value as never }, create: { key, label, group: 'Sistem', type: 'json', value: value as never, description: 'Diatur dari Pengaturan Kiosk & Pembayaran.' } });
    }
    for (const ch of changes) await this.prisma.auditLog.create({ data: { action: 'kiosk.swalayan', userId: u.id, branchId: ch.branchId, entity: 'Branch', entityId: ch.branchId, data: { from: ch.from, to: ch.to } as never } }).catch(() => undefined);
    return this.storeCfg();
  }

  /** Titik lokasi & radius per cabang untuk toko online. */
  @Roles('SUPERADMIN') @Patch('branches/:id/geo')
  geo(@Param('id') i: string, @Body(new ZodPipe(geoSchema)) b: z.infer<typeof geoSchema>) { return this.prisma.branch.update({ where: { id: i }, data: b }); }
}

/**
 * QRIS di layar kasir. Gateway aktif (Midtrans/Xendit) → QR dinamis sesuai total, lunas terdeteksi otomatis.
 * Belum ada gateway → QRIS statis toko (gambar dari Pengaturan Kiosk & Pembayaran), kasir konfirmasi manual.
 */
@Controller('sales/qris')
export class KasirQrisController {
  constructor(private readonly pay: PaymentFactory, private readonly prisma: PrismaService) {}

  @Get('mode') async mode() {
    const c = await this.pay.config();
    const gateway = (c.provider === 'midtrans' && !!c.midtrans.serverKey) || (c.provider === 'xendit' && !!c.xendit.secretKey);
    return { gateway, provider: gateway ? c.provider : 'manual', staticQr: c.manualQrisUrl || null };
  }

  @Post() async create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(z.object({ branchId: id, amount: z.number().int().positive().max(100_000_000) }))) b: { branchId: string; amount: number }) {
    if (!u.allBranches && u.role !== 'SUPERADMIN' && !u.branchIds.includes(b.branchId)) throw new BadRequestException('Tidak punya akses ke cabang ini');
    const c = await this.pay.config();
    if (c.provider === 'manual') throw new BadRequestException('Payment gateway belum diatur, pakai QRIS statis');
    const br = await this.prisma.branch.findUnique({ where: { id: b.branchId }, select: { code: true } });
    const ref = `KSR-${br?.code ?? 'X'}-${Date.now().toString(36).toUpperCase()}`;
    const qr = await this.pay.build(c).createQris({ orderRef: ref, amount: b.amount, expiryMinutes: 15 });
    const img = qr.qrString ? await QRCode.toDataURL(qr.qrString, { margin: 1, width: 360 }) : qr.qrUrl ?? null;
    await this.prisma.payment.create({ data: { orderRef: ref, provider: c.provider, amount: b.amount, providerRef: qr.providerRef, qrUrl: qr.qrUrl, qrString: qr.qrString, expiresAt: qr.expiresAt } });
    return { ref, qr: img, expiresAt: qr.expiresAt, provider: c.provider };
  }

  /** Cek status ke gateway (dipanggil berkala oleh kasir); webhook juga bisa menandai lunas lebih dulu. */
  @Get(':ref') async status(@Param('ref') ref: string) {
    const p = await this.prisma.payment.findUnique({ where: { orderRef: ref } });
    if (!p || !ref.startsWith('KSR-')) throw new BadRequestException('Pembayaran tidak ditemukan');
    if (p.status !== 'PENDING') return { status: p.status, paidAt: p.paidAt };
    let st: 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED' = 'PENDING';
    try { st = await this.pay.build(await this.pay.config(), p.provider as 'midtrans' | 'xendit').status(ref, p.providerRef); } catch { /* jaringan: coba lagi nanti */ }
    if (st === 'PENDING' && p.expiresAt < new Date()) st = 'EXPIRED';
    if (st !== 'PENDING') await this.prisma.payment.update({ where: { orderRef: ref }, data: { status: st, ...(st === 'PAID' ? { paidAt: new Date() } : {}) } });
    return { status: st };
  }

  @Post(':ref/cancel') async cancel(@Param('ref') ref: string) {
    await this.prisma.payment.updateMany({ where: { orderRef: ref, status: 'PENDING' }, data: { status: 'EXPIRED' } });
    return { ok: true };
  }
}

@Module({
  imports: [StockModule],
  controllers: [KioskController, KioskStaffController, ShopController, PaymentsController, CommerceAdminController, KasirQrisController],
  providers: [CommerceService, PaymentFactory, KioskStaffService, ShopOpenGuard],
})
export class CommerceModule implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private readonly c: CommerceService) {}
  onModuleInit() { this.timer = setInterval(() => { this.c.expireDue().catch(() => undefined); }, 60_000); }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
}
