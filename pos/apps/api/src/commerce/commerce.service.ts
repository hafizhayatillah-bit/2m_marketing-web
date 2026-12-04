import { productImages } from '../master/product-images';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StockService } from '../stock/stock.service';
import { canAccessBranch, type AccessUser } from '../common/access';
import { roundUp100, unitPriceFor, withBranchPrice } from '../master/pricing';
import { invoiceNo, subtotalOf, totalWithRounding } from '../sales/sales-rules';
import { canOrder, deliveryFee, hashCode, needsRefund, newPairCode, nearestBranch, pairAttempt, type OrderStatus, type PairLock, type PayState } from './commerce-rules';
import { PaymentFactory } from './payment.provider';
import { paperMmOf, shopEnabled, storeFor, type StoreCfg } from './store-rules';
import { DEFAULT_LOCK_TTL_MIN } from '../stock/stock-rules';
import type { Order as OrderRow, Payment as PaymentRow } from '../generated/prisma/client';

export interface OrderInput {
  channel: 'KIOSK' | 'ONLINE';
  branchId: string;
  deviceId?: string;
  clientKey: string;
  lines: { productId: string; unitName: string; qty: number }[];
  fulfilment?: 'AMBIL' | 'ANTAR';
  customerName?: string;
  customerPhone?: string;
  address?: string;
  zoneId?: string;
}

export { DEFAULT_STORE, type StoreCfg } from './store-rules';
export interface Zone { id: string; branchId: string; name: string; fee: number; freeAbove: number }
/** Tampilan katalog per produk (Kiosk › Katalog Kiosk). Default: tampil di online & kiosk. */
export interface CatItem { online?: boolean; kiosk?: boolean; title?: string; desc?: string }

const PAIR_CODE_VALID_HOURS = 24;

@Injectable()
export class CommerceService {
  private readonly log = new Logger('Commerce');
  private readonly pairLocks = new Map<string, PairLock>();
  constructor(private readonly prisma: PrismaService, private readonly stock: StockService, private readonly pay: PaymentFactory) {}

  // ---------- Pengaturan toko ----------
  async settings(branchId?: string) {
    const rows = await this.prisma.setting.findMany({ where: { key: { in: ['shop_delivery_flat', 'shop_free_delivery_above', 'shop_ecom_buffer', 'shop_enabled', 'shop_store', 'shop_banners'] } } });
    const m = new Map(rows.map((r) => [r.key, r.value]));
    const store = (m.get('shop_store') ?? {}) as { branches?: Record<string, StoreCfg>; zones?: Zone[] };
    const cfg: StoreCfg = storeFor(store, branchId);
    return {
      store: cfg,
      zones: (store.zones ?? []).filter((z) => !branchId || z.branchId === branchId),
      banners: ((m.get('shop_banners') ?? []) as { title: string; text: string; active: boolean }[]).filter((b) => b.active),
      enabled: shopEnabled(m.get('shop_enabled')),
      flat: Number(m.get('shop_delivery_flat') ?? 10000),
      freeAbove: Number(m.get('shop_free_delivery_above') ?? 0),
      buffer: Number(m.get('shop_ecom_buffer') ?? 5),
    };
  }

  /** Apakah toko online bawaan buka (setelan `shop_enabled`)? Dipakai `ShopOpenGuard` untuk menutup `/api/shop/*`. */
  async shopOpen(): Promise<boolean> {
    const row = await this.prisma.setting.findUnique({ where: { key: 'shop_enabled' } });
    return shopEnabled(row?.value);
  }

  // ---------- Katalog ----------
  /** Katalog untuk satu cabang. Harga = Retail. Online dikurangi buffer. */
  async catalog(branchId: string, channel: 'KIOSK' | 'ONLINE', q?: string) {
    const buffer = channel === 'ONLINE' ? (await this.settings()).buffer : 0;
    const products = await this.prisma.product.findMany({
      where: { isActive: true, ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) },
      include: { units: true, subCategory: { select: { name: true } } },
      omit: { imageUrl: true },
      orderBy: { name: 'asc' },
      take: 300,
    });
    const imgs = await productImages(this.prisma, products.map((p) => p.id));
    const catRow = await this.prisma.setting.findUnique({ where: { key: 'shop_catalog' } });
    const cat = (catRow?.value ?? {}) as Record<string, CatItem>;
    const bals = await this.prisma.stockBalance.findMany({ where: { branchId, productId: { in: products.map((p) => p.id) } } });
    const ovs = await this.prisma.productBranchPrice.findMany({ where: { branchId, productId: { in: products.map((p) => p.id) } } });
    const avail = new Map(bals.map((b) => [b.productId, Math.max(0, b.onHand - b.reserved - buffer)]));
    return products
      .map((p) => {
        const base = avail.get(p.id) ?? 0;
        const units = withBranchPrice(p.units, ovs.filter((o) => o.productId === p.id))
          .filter((u) => u.priceRetail > 0 && Math.floor(base / u.conversion) > 0)
          .map((u) => ({ unitName: u.unitName, conversion: u.conversion, price: u.priceRetail, available: Math.floor(base / u.conversion) }));
        const c = cat[p.id] ?? {};
        return { id: p.id, code: p.code, name: c.title || p.name, desc: c.desc ?? '', img: imgs.get(p.id) ?? null, show: channel === 'KIOSK' ? c.kiosk !== false : c.online !== false, category: p.subCategory?.name ?? '', units };
      })
      .filter((p) => p.show && p.units.length > 0)
      .map(({ show: _s, ...p }) => p);
  }

  /** Cabang terdekat yang melayani lokasi (toko online). */
  async nearest(lat: number, lng: number) {
    const branches = await this.prisma.branch.findMany({ where: { isActive: true, ecomEnabled: true } });
    const hit = nearestBranch(branches, { lat, lng });
    if (!hit) return null;
    return { branchId: hit.branch.id, name: hit.branch.name, km: Math.round(hit.km * 10) / 10 };
  }

  // ---------- Perangkat kiosk ----------
  private guardBranch(user: AccessUser, branchId: string) {
    if (!canAccessBranch(user, branchId)) throw new ForbiddenException('Tidak punya akses ke cabang ini');
  }

  async listDevices(user: AccessUser, branchId?: string) {
    if (branchId) this.guardBranch(user, branchId);
    const rows = await this.prisma.kioskDevice.findMany({ where: branchId ? { branchId } : {}, orderBy: { createdAt: 'desc' } });
    return rows.filter((d) => canAccessBranch(user, d.branchId)).map((d) => ({ id: d.id, branchId: d.branchId, name: d.name, paperMm: paperMmOf(d.paperMm), isActive: d.isActive, paired: !!d.tokenHash, pairedAt: d.pairedAt, lastSeenAt: d.lastSeenAt, codePending: !!d.pairCodeHash && !!d.pairExpiresAt && d.pairExpiresAt > new Date() }));
  }

  async createDevice(user: AccessUser, branchId: string, name: string) {
    this.guardBranch(user, branchId);
    const d = await this.prisma.kioskDevice.create({ data: { branchId, name } });
    return this.newCode(user, d.id);
  }

  /** Buat kode pairing 6 digit baru (sekali pakai). Kode asli hanya ditampilkan sekali ini. */
  async newCode(user: AccessUser, id: string) {
    const d = await this.prisma.kioskDevice.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Perangkat tidak ditemukan');
    this.guardBranch(user, d.branchId);
    for (let i = 0; i < 20; i++) {
      const code = newPairCode();
      const h = hashCode(code);
      const clash = await this.prisma.kioskDevice.findFirst({ where: { pairCodeHash: h, pairExpiresAt: { gt: new Date() } } });
      if (clash) continue;
      const expiresAt = new Date(Date.now() + PAIR_CODE_VALID_HOURS * 3_600_000);
      // kode baru = perangkat lama harus pairing ulang
      await this.prisma.kioskDevice.update({ where: { id }, data: { pairCodeHash: h, pairExpiresAt: expiresAt, tokenHash: null, pairedAt: null } });
      return { id, name: d.name, code, expiresAt };
    }
    throw new BadRequestException('Gagal membuat kode, coba lagi');
  }

  async setDeviceActive(user: AccessUser, id: string, isActive: boolean) {
    const d = await this.prisma.kioskDevice.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Perangkat tidak ditemukan');
    this.guardBranch(user, d.branchId);
    return this.prisma.kioskDevice.update({ where: { id }, data: { isActive, ...(isActive ? {} : { tokenHash: null }) } });
  }

  /** Publik. 5 kode salah dari IP yang sama = terkunci 30 detik. */
  async pair(ip: string, code: string) {
    const now = Date.now();
    const cur = this.pairLocks.get(ip) ?? { fails: 0, lockedUntil: 0 };
    const blocked = pairAttempt(cur, false, now);
    if (!blocked.allowed) throw new BadRequestException(`Terlalu banyak percobaan. Coba lagi ${blocked.waitSeconds} detik.`);
    const dev = await this.prisma.kioskDevice.findFirst({ where: { pairCodeHash: hashCode(code), pairExpiresAt: { gt: new Date() }, isActive: true } });
    if (!dev) {
      this.pairLocks.set(ip, blocked.state);
      throw new BadRequestException('Kode salah atau sudah tidak berlaku');
    }
    this.pairLocks.set(ip, { fails: 0, lockedUntil: 0 });
    const token = randomBytes(32).toString('hex');
    // sekali pakai: kosongkan kode saat dipakai
    const n = await this.prisma.kioskDevice.updateMany({ where: { id: dev.id, pairCodeHash: dev.pairCodeHash }, data: { pairCodeHash: null, pairExpiresAt: null, tokenHash: hashCode(token), pairedAt: new Date() } });
    if (n.count === 0) throw new BadRequestException('Kode sudah dipakai');
    const branch = await this.prisma.branch.findUniqueOrThrow({ where: { id: dev.branchId } });
    const { store } = await this.settings(branch.id);
    return { token, deviceId: dev.id, deviceName: dev.name, branchId: branch.id, branchName: branch.name, swalayan: store.swalayan, cetakStruk: store.cetakStrukKiosk, paperMm: paperMmOf(dev.paperMm), idleDetik: store.idleDetik };
  }

  /**
   * Mode kiosk untuk perangkat ini. Dibaca kiosk setiap dibuka, jadi perubahan sakelar tidak butuh pairing ulang.
   * `cetakStruk` + `paperMm` + alamat/telepon cabang dipakai struk kiosk (WP-07).
   */
  async kioskConfig(token: string | undefined) {
    const dev = await this.deviceFromToken(token);
    const [branch, { store }, app] = await Promise.all([
      this.prisma.branch.findUniqueOrThrow({ where: { id: dev.branchId }, select: { name: true, address: true, phone: true } }),
      this.settings(dev.branchId),
      this.prisma.setting.findUnique({ where: { key: 'app_name' } }),
    ]);
    return {
      swalayan: store.swalayan, branchName: branch.name, storeName: typeof app?.value === 'string' && app.value ? app.value : '2M Sembako',
      cetakStruk: store.cetakStrukKiosk, paperMm: paperMmOf(dev.paperMm), idleDetik: store.idleDetik, branchAddress: branch.address ?? '', branchPhone: branch.phone ?? '',
    };
  }

  /** Sinyal hidup kiosk. `deviceFromToken` sudah memperbarui `lastSeenAt` (paling sering tiap 30 detik). */
  async kioskPing(token: string | undefined) {
    await this.deviceFromToken(token);
    return { ok: true };
  }

  async deviceFromToken(token: string | undefined) {
    if (!token) throw new UnauthorizedException('Perangkat belum dipasangkan');
    const dev = await this.prisma.kioskDevice.findUnique({ where: { tokenHash: hashCode(token) } });
    if (!dev || !dev.isActive) throw new UnauthorizedException('Perangkat tidak dikenali, pasangkan ulang');
    if (!dev.lastSeenAt || Date.now() - dev.lastSeenAt.getTime() > 30_000) await this.prisma.kioskDevice.update({ where: { id: dev.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
    return dev;
  }

  // ---------- Pesanan ----------
  private async numberFor(prefix: string) {
    const d = new Date();
    const ymd = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
    for (let i = 0; i < 10; i++) {
      const n = `${prefix}${ymd}${randomInt(10000, 99999)}`;
      if (!(await this.prisma.order.findUnique({ where: { number: n } }))) return n;
    }
    throw new BadRequestException('Gagal membuat nomor pesanan');
  }

  async createOrder(input: OrderInput) {
    const dup = await this.prisma.order.findUnique({ where: { clientKey: input.clientKey } });
    if (dup) return this.view(dup.id);

    const st = await this.settings(input.branchId);
    if (input.channel === 'KIOSK' && !st.store.kiosk) throw new BadRequestException('Kiosk cabang ini sedang tidak aktif');
    if (input.channel === 'ONLINE') {
      if (!st.store.online) throw new BadRequestException('Toko online cabang ini sedang tidak aktif');
      if (input.fulfilment === 'ANTAR' && !st.store.antar) throw new BadRequestException('Layanan antar sedang tidak tersedia');
      if ((input.fulfilment ?? 'AMBIL') === 'AMBIL' && !st.store.ambil) throw new BadRequestException('Ambil di toko sedang tidak tersedia');
      if (!st.enabled) throw new BadRequestException('Toko online sedang tutup');
      const br = await this.prisma.branch.findUnique({ where: { id: input.branchId } });
      if (!br || !br.isActive || !br.ecomEnabled) throw new BadRequestException('Cabang tidak melayani toko online');
      if (!input.customerName?.trim() || !/^\d{8,15}$/.test(input.customerPhone ?? '')) throw new BadRequestException('Nama dan nomor HP wajib diisi');
      if (input.fulfilment === 'ANTAR' && !input.address?.trim()) throw new BadRequestException('Alamat pengiriman wajib diisi');
    }

    const pids = input.lines.map((l) => l.productId);
    const ovs = await this.prisma.productBranchPrice.findMany({ where: { branchId: input.branchId, productId: { in: pids } } });
    const units = (await this.prisma.productUnit.findMany({ where: { productId: { in: pids } } })).flatMap((u) => withBranchPrice([u], ovs.filter((o) => o.productId === u.productId)));
    const lines = input.lines.map((l) => {
      const u = units.find((x) => x.productId === l.productId && x.unitName.toLowerCase() === l.unitName.toLowerCase());
      if (!u) throw new BadRequestException(`Satuan ${l.unitName} tidak ada`);
      try {
        return { productId: l.productId, unitName: u.unitName, conversion: u.conversion, qty: l.qty, unitPrice: unitPriceFor({ unit: u, tier: 'RETAIL', qty: l.qty }), unitCost: u.costPrice };
      } catch (e) { throw new BadRequestException((e as Error).message); }
    });
    const subtotal = subtotalOf(lines);
    const fulfilment = input.channel === 'ONLINE' ? (input.fulfilment ?? 'AMBIL') : 'AMBIL';
    if (input.channel === 'ONLINE' && subtotal < st.store.minOrder) throw new BadRequestException(`Minimal belanja Rp${st.store.minOrder.toLocaleString('id-ID')}`);
    const zone = st.zones.find((z) => z.id === input.zoneId);
    if (fulfilment === 'ANTAR' && st.zones.length > 0 && !zone) throw new BadRequestException('Pilih zona pengiriman');
    const fee = zone ? deliveryFee(fulfilment, subtotal, zone.fee, zone.freeAbove) : deliveryFee(fulfilment, subtotal, st.flat, st.freeAbove);
    const { total } = totalWithRounding(subtotal + fee, 0);

    const channel = input.channel === 'KIOSK' ? 'KIOSK' : 'ECOMMERCE';
    const tset = await this.prisma.setting.findUnique({ where: { key: channel === 'KIOSK' ? 'ttl_kiosk' : 'ttl_online' } });
    const ttl = Math.max(1, Number(tset?.value) || DEFAULT_LOCK_TTL_MIN[channel]);
    const keys: string[] = [];
    try {
      for (let i = 0; i < lines.length; i++) {
        const key = `ord:${input.clientKey}:${i}`;
        await this.stock.reserve({ key, branchId: input.branchId, productId: lines[i].productId, qty: lines[i].qty * lines[i].conversion, channel, ecomBuffer: st.buffer, ttlMin: ttl });
        keys.push(key);
      }
    } catch (e) {
      for (const k of keys) await this.stock.release(k).catch(() => undefined);
      throw e;
    }

    const number = await this.numberFor(input.channel === 'KIOSK' ? 'K' : 'W');
    try {
      const provider = await this.pay.get();
      const qr = await provider.createQris({ orderRef: number, amount: total, expiryMinutes: ttl });
      const order = await this.prisma.$transaction(async (tx) => {
        await tx.payment.create({ data: { orderRef: number, provider: provider.name, amount: total, providerRef: qr.providerRef, qrUrl: qr.qrUrl, qrString: qr.qrString, expiresAt: qr.expiresAt } });
        return tx.order.create({
          data: {
            number, clientKey: input.clientKey, channel: input.channel, branchId: input.branchId, deviceId: input.deviceId, items: lines, subtotal, deliveryFee: fee, total, fulfilment,
            customerName: input.customerName?.trim(), customerPhone: input.customerPhone, address: input.address?.trim(), paymentRef: number, reservationKeys: keys, expiresAt: qr.expiresAt,
          },
        });
      });
      return this.view(order.id);
    } catch (e) {
      for (const k of keys) await this.stock.release(k).catch(() => undefined);
      throw e;
    }
  }

  /** Tampilan aman untuk klien (tanpa data internal). */
  async view(id: string) {
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id } });
    const p = o.paymentRef ? await this.prisma.payment.findUnique({ where: { orderRef: o.paymentRef } }) : null;
    return this.shape(o, p, await this.productNames([o]));
  }

  /** Seperti `view()` untuk banyak pesanan sekaligus (panel staf kiosk, WP-08), ditambah `id` untuk aksi. */
  async viewMany(rows: OrderRow[]) {
    if (rows.length === 0) return [];
    const refs = rows.map((o) => o.paymentRef).filter((x): x is string => !!x);
    const pays = new Map((await this.prisma.payment.findMany({ where: { orderRef: { in: refs } } })).map((p) => [p.orderRef, p]));
    const names = await this.productNames(rows);
    return rows.map((o) => ({ id: o.id, ...this.shape(o, (o.paymentRef && pays.get(o.paymentRef)) || null, names) }));
  }

  /** Nama barang untuk struk kiosk (WP-07): `items` hanya menyimpan productId. */
  private async productNames(rows: Pick<OrderRow, 'items'>[]) {
    const ids = [...new Set(rows.flatMap((o) => ((Array.isArray(o.items) ? o.items : []) as { productId?: string }[]).map((l) => l.productId)).filter((x): x is string => typeof x === 'string'))];
    return new Map(ids.length ? (await this.prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]) : []);
  }

  private shape(o: OrderRow, p: PaymentRow | null, names: Map<string, string>) {
    // Daftar field eksplisit: `items` di database juga menyimpan `unitCost` (harga modal), yang tidak boleh sampai ke kiosk / pelacakan publik (WP-12).
    const raw = (Array.isArray(o.items) ? o.items : []) as { productId?: string; unitName?: string; conversion?: number; qty?: number; unitPrice?: number }[];
    const items = raw.map((l) => ({ productId: l.productId, unitName: l.unitName, conversion: l.conversion, qty: l.qty, unitPrice: l.unitPrice, name: (l.productId && names.get(l.productId)) || 'Barang' }));
    return {
      number: o.number, status: o.status, channel: o.channel, total: o.total, subtotal: o.subtotal, deliveryFee: o.deliveryFee, fulfilment: o.fulfilment,
      items, expiresAt: o.expiresAt, createdAt: o.createdAt, note: o.note,
      payment: p ? { provider: p.provider, status: p.status, qrUrl: p.qrUrl, qrString: p.qrString, expiresAt: p.expiresAt, paidAt: p.paidAt } : null,
    };
  }

  /** Cek status; bila masih menunggu, tanya gateway dan terapkan hasilnya. */
  async refresh(number: string) {
    const o = await this.prisma.order.findUnique({ where: { number } });
    if (!o) throw new NotFoundException('Pesanan tidak ditemukan');
    if (o.status === 'MENUNGGU_BAYAR') {
      let state: PayState = 'PENDING';
      try { const pm = await this.prisma.payment.findUnique({ where: { orderRef: o.number } }); state = await (await this.pay.get()).status(o.number, pm?.providerRef); } catch (e) { this.log.warn(`Cek status gagal: ${(e as Error).message}`); }
      if (state === 'PENDING' && o.expiresAt < new Date()) state = 'EXPIRED';
      if (state !== 'PENDING') await this.applyPayment(o.number, state);
    }
    return this.view(o.id);
  }

  /** Webhook Midtrans: verifikasi tanda tangan, lalu tanya ulang ke gateway (jangan percaya isi webhook saja). */
  async midtransWebhook(body: Record<string, string>) {
    if (!(await this.pay.verifyMidtrans(body))) throw new UnauthorizedException('Tanda tangan tidak valid');
    const ref = String(body.order_id ?? '');
    if (ref.startsWith('KSR-')) { await this.refreshKasir(ref); return { ok: true }; }
    const o = await this.prisma.order.findUnique({ where: { number: ref } });
    if (!o) return { ok: true }; // order lain / tes dashboard: abaikan
    await this.refresh(ref);
    return { ok: true };
  }

  /** Webhook Xendit (qr.payment): cek token callback, lalu tanya ulang status ke Xendit. */
  async xenditWebhook(token: string | undefined, body: { data?: { reference_id?: string }; reference_id?: string }) {
    if (!(await this.pay.verifyXendit(token))) throw new UnauthorizedException('Token callback tidak valid');
    const ref = String(body.data?.reference_id ?? body.reference_id ?? '');
    if (ref.startsWith('KSR-')) await this.refreshKasir(ref);
    else if (ref && (await this.prisma.order.findUnique({ where: { number: ref } }))) await this.refresh(ref);
    return { ok: true };
  }

  /** QRIS kasir: tandai lunas begitu gateway mengonfirmasi (kasir juga mengecek berkala). */
  private async refreshKasir(ref: string) {
    const p = await this.prisma.payment.findUnique({ where: { orderRef: ref } });
    if (!p || p.status !== 'PENDING') return;
    const st = await (await this.pay.get()).status(ref, p.providerRef).catch(() => 'PENDING' as const);
    if (st !== 'PENDING') await this.prisma.payment.update({ where: { orderRef: ref }, data: { status: st, ...(st === 'PAID' ? { paidAt: new Date() } : {}) } });
  }

  async applyPayment(number: string, state: PayState) {
    const o = await this.prisma.order.findUnique({ where: { number } });
    if (!o) return;
    if (state === 'PAID') {
      await this.prisma.payment.updateMany({ where: { orderRef: number, status: { not: 'PAID' } }, data: { status: 'PAID', paidAt: new Date() } });
      if (o.status === 'MENUNGGU_BAYAR') return this.finalize(number);
      if (o.status === 'KEDALUWARSA' || o.status === 'BATAL') {
        await this.prisma.order.update({ where: { id: o.id }, data: { note: 'PERLU REFUND: pembayaran masuk setelah pesanan dibatalkan/kedaluwarsa.' } });
      }
      return;
    }
    if (o.status !== 'MENUNGGU_BAYAR') return;
    const claimed = await this.prisma.order.updateMany({ where: { id: o.id, status: 'MENUNGGU_BAYAR' }, data: { status: state === 'EXPIRED' ? 'KEDALUWARSA' : 'BATAL', note: state === 'FAILED' ? 'Pembayaran gagal/ditolak' : null } });
    if (claimed.count === 0) return;
    await this.prisma.payment.updateMany({ where: { orderRef: number, status: 'PENDING' }, data: { status: state } });
    await this.releaseAll(o.reservationKeys);
  }

  private async releaseAll(keys: unknown) {
    for (const k of (Array.isArray(keys) ? keys : []) as string[]) await this.stock.release(k).catch(() => undefined);
  }

  /** Setelah dibayar: potong stok dan catat penjualan. Idempoten, aman dipanggil ulang. */
  async finalize(number: string) {
    const o = await this.prisma.order.findUniqueOrThrow({ where: { number } });
    const claimed = await this.prisma.order.updateMany({ where: { id: o.id, status: 'MENUNGGU_BAYAR' }, data: { status: o.channel === 'KIOSK' ? 'SELESAI' : 'DIBAYAR' } });
    if (claimed.count) await this.logOrder(o.id, 'Dibayar', 'Sistem pembayaran').catch(() => undefined);
    void claimed; // idempoten: komit stok & penjualan di bawah aman diulang
    const keys = (Array.isArray(o.reservationKeys) ? o.reservationKeys : []) as string[];
    for (const k of keys) await this.stock.commit(k, undefined, o.number);
    const branch = await this.prisma.branch.findUniqueOrThrow({ where: { id: o.branchId } });
    const lines = o.items as unknown as { productId: string; unitName: string; conversion: number; qty: number; unitPrice: number; unitCost: number }[];
    const day = new Date();
    const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
    const seq = (await this.prisma.sale.count({ where: { branchId: o.branchId, createdAt: { gte: start, lt: new Date(start.getTime() + 86_400_000) } } })) + 1;
    const exists = await this.prisma.sale.findUnique({ where: { clientUuid: `order:${o.id}` } });
    if (!exists) {
      const sale = await this.prisma.sale.create({
        data: {
          invoiceNo: invoiceNo(branch.code, day, seq), clientUuid: `order:${o.id}`, branchId: o.branchId, cashierId: o.channel === 'KIOSK' ? `kiosk:${o.deviceId ?? ''}` : 'online',
          channel: o.channel === 'KIOSK' ? 'KIOSK' : 'ECOMMERCE', subtotal: o.subtotal + o.deliveryFee, discount: 0, rounding: o.total - (o.subtotal + o.deliveryFee), total: o.total, paid: o.total, change: 0,
          lines: { create: lines.map((l) => ({ productId: l.productId, unitName: l.unitName, conversion: l.conversion, qty: l.qty, unitPrice: l.unitPrice, unitCost: l.unitCost })) },
          payments: { create: [{ method: 'QRIS', amount: o.total }] },
        },
      });
      await this.prisma.order.update({ where: { id: o.id }, data: { saleId: sale.id } });
    }
  }

  // ---------- Pelacakan (toko online) ----------
  async track(number: string, phone: string) {
    const o = await this.prisma.order.findUnique({ where: { number } });
    if (!o || o.customerPhone !== phone) throw new NotFoundException('Pesanan tidak ditemukan');
    return this.refresh(number);
  }

  // ---------- Back office ----------
  async listOrders(user: AccessUser, branchId?: string, status?: string) {
    if (branchId) this.guardBranch(user, branchId);
    const ids = branchId ? [branchId] : user.allBranches ? undefined : user.branchIds;
    const rows = await this.prisma.order.findMany({ where: { ...(ids ? { branchId: { in: ids } } : {}), ...(status ? { status: status as never } : {}) }, orderBy: { createdAt: 'desc' }, take: 300 });
    const pids = [...new Set(rows.flatMap((o) => (o.items as { productId: string }[]).map((l) => l.productId)))];
    const names = new Map((await this.prisma.product.findMany({ where: { id: { in: pids } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
    const pays = new Map((await this.prisma.payment.findMany({ where: { orderRef: { in: rows.map((o) => o.number) } }, select: { orderRef: true, provider: true, status: true, paidAt: true } })).map((p) => [p.orderRef, p]));
    return rows.map((o) => ({ ...o, payment: pays.get(o.number) ?? null, items: (o.items as { productId: string; unitName: string; qty: number; unitPrice: number }[]).map((l) => ({ ...l, name: names.get(l.productId) ?? l.productId })) }));
  }
  /** Catat riwayat pesanan. */
  async logOrder(id: string, s: string, by: string) {
    const o = await this.prisma.order.findUnique({ where: { id }, select: { log: true } });
    const list = Array.isArray(o?.log) ? (o!.log as unknown[]) : [];
    await this.prisma.order.update({ where: { id }, data: { log: [...list, { t: new Date().toISOString(), s, by }] as never } });
  }
  async editOrder(user: AccessUser & { name?: string }, id: string, b: { address?: string; note?: string }) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException('Pesanan tidak ditemukan');
    this.guardBranch(user, o.branchId);
    if (['SELESAI', 'BATAL', 'KEDALUWARSA'].includes(o.status)) throw new BadRequestException('Pesanan sudah selesai');
    await this.prisma.order.update({ where: { id }, data: { ...(b.address !== undefined ? { address: b.address } : {}), ...(b.note !== undefined ? { note: b.note } : {}) } });
    await this.logOrder(id, 'Detail pesanan diubah', user.name ?? 'Staf');
    return { ok: true };
  }
  async deleteOrder(user: AccessUser, id: string) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException('Pesanan tidak ditemukan');
    this.guardBranch(user, o.branchId);
    if (!['BATAL', 'KEDALUWARSA'].includes(o.status)) throw new BadRequestException('Hanya pesanan batal/kedaluwarsa yang bisa dihapus');
    if (o.note?.startsWith('PERLU REFUND') && !o.refundDone) throw new BadRequestException('Selesaikan refund dulu');
    await this.prisma.order.delete({ where: { id } });
    await this.prisma.payment.deleteMany({ where: { orderRef: o.number } });
    return { ok: true };
  }
  async refundDone(user: AccessUser & { name?: string }, id: string) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException('Pesanan tidak ditemukan');
    this.guardBranch(user, o.branchId);
    await this.prisma.order.update({ where: { id }, data: { refundDone: true } });
    await this.logOrder(id, 'Refund ke pembeli selesai', user.name ?? 'Staf');
    return { ok: true };
  }
  async deleteDevice(user: AccessUser, id: string) {
    const d = await this.prisma.kioskDevice.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Perangkat tidak ditemukan');
    this.guardBranch(user, d.branchId);
    await this.prisma.kioskDevice.delete({ where: { id } });
    return { ok: true };
  }
  async renameDevice(user: AccessUser, id: string, b: { name?: string; branchId?: string; paperMm?: number }) {
    const d = await this.prisma.kioskDevice.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Perangkat tidak ditemukan');
    this.guardBranch(user, d.branchId);
    if (b.branchId) this.guardBranch(user, b.branchId);
    return this.prisma.kioskDevice.update({ where: { id }, data: { ...(b.name ? { name: b.name } : {}), ...(b.branchId ? { branchId: b.branchId } : {}), ...(b.paperMm !== undefined ? { paperMm: paperMmOf(b.paperMm) } : {}) } });
  }

  async moveOrder(user: AccessUser, id: string, to: OrderStatus, note?: string) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException('Pesanan tidak ditemukan');
    this.guardBranch(user, o.branchId);
    if (!canOrder(o.status as OrderStatus, to)) throw new BadRequestException(`Tidak bisa dari ${o.status} ke ${to}`);
    const refund = needsRefund(o.status as OrderStatus, to);
    const next = await this.prisma.order.update({ where: { id }, data: { status: to, note: refund ? `PERLU REFUND. ${note ?? ''}`.trim() : (note ?? o.note) } });
    await this.logOrder(id, ({ DISIAPKAN: 'Disiapkan', SIAP_DIAMBIL: 'Siap diambil', DIKIRIM: 'Dikirim', SELESAI: 'Selesai', BATAL: 'Dibatalkan' } as Record<string, string>)[to] ?? to, (user as { name?: string }).name ?? 'Staf');
    if (to === 'BATAL' && o.status === 'MENUNGGU_BAYAR') {
      // Belum dibayar: lepas kunci stok supaya barang tersedia lagi di semua channel.
      for (const k of (Array.isArray(o.reservationKeys) ? o.reservationKeys : []) as string[]) await this.stock.release(k).catch(() => undefined);
    }
    if (refund && o.saleId) {
      // kembalikan stok & batalkan penjualan lewat void penjualan biasa agar laporan konsisten
      await this.prisma.sale.update({ where: { id: o.saleId }, data: { status: 'VOID', voidReason: `Pesanan ${o.number} dibatalkan` } }).catch(() => undefined);
      const lines = o.items as unknown as { productId: string; conversion: number; qty: number }[];
      await this.prisma.$transaction(async (tx) => {
        for (const l of lines) await this.stock.move(tx, { branchId: o.branchId, productId: l.productId, delta: l.qty * l.conversion, type: 'RETUR_JUAL', refType: 'order', refId: o.number, userId: user.id });
      });
    }
    return next;
  }

  /** Staf menandai pembayaran sudah diterima (mode pembayaran manual). */
  async confirmManual(user: AccessUser, id: string) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException('Pesanan tidak ditemukan');
    this.guardBranch(user, o.branchId);
    if ((await this.pay.get()).name !== 'manual') throw new BadRequestException('Konfirmasi manual hanya untuk mode pembayaran manual');
    await this.applyPayment(o.number, 'PAID');
    return this.view(o.id);
  }

  /** Dipanggil berkala: pesanan menunggu yang lewat batas dibatalkan. */
  async expireDue() {
    const due = await this.prisma.order.findMany({ where: { status: 'MENUNGGU_BAYAR', expiresAt: { lt: new Date() } }, take: 100 });
    for (const o of due) await this.refresh(o.number).catch((e: Error) => this.log.warn(e.message));
    return due.length;
  }
}
