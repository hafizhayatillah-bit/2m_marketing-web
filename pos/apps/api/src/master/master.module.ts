import { BadRequestException, Body, Controller, Get, Module, NotFoundException, Param, Patch, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import { MasterEditGuard } from './master-edit.guard';
import { z } from 'zod';
import { CurrentUser, Public, Roles } from '../common/decorators';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { autoProductCode, defaultRekanPrice, nextSeq } from './pricing';

const name = z.string().trim().min(1, 'Nama wajib diisi').max(120);
const rp = z.number().int().min(0).max(1_000_000_000);

const desc = z.string().trim().max(300).optional().nullable();
const opt = (n = 120) => z.string().trim().max(n).optional().nullable();
const categorySchema = z.object({ name, description: desc });
const subSchema = z.object({
  categoryId: z.string().min(1),
  code: z.string().regex(/^\d{5}$/, 'Kode sub kategori harus 5 digit').optional(),
  name,
  description: desc,
});
const unitSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3}$/, 'Kode satuan 3 karakter'), name, description: desc });
const supplierSchema = z.object({ name, contact: opt(), phone: z.string().trim().max(32).optional().nullable(), email: opt(), city: opt(), bankName: opt(), rekName: opt(), rekNo: opt(40), address: opt(300) });
const kinds = ['BANK', 'KATEGORI_KONSUMEN', 'METODE_BAYAR', 'OPSI_PENGIRIMAN', 'KATEGORI_PENGELUARAN'] as const;
const itemSchema = z.object({ kind: z.enum(kinds), name, extra: z.record(z.string(), z.unknown()).optional() });
const archiveSchema = z.object({ isActive: z.boolean() });
const itemEditSchema = z.object({ name: z.string().trim().min(1).max(120).optional(), extra: z.record(z.string(), z.unknown()).optional(), isActive: z.boolean().optional() });

const unitPriceSchema = z.object({
  unitName: z.string().trim().min(1).max(40),
  conversion: z.number().int().min(1).default(1),
  costPrice: rp.default(0),
  priceRetail: rp.default(0),
  priceWarung: rp.default(0),
  priceRekan: rp.default(0),
  grosirMinQty: z.number().int().min(0).default(0),
  priceGrosir: rp.default(0),
  barcode: z.string().trim().max(60).optional().nullable(),
});
const productSchema = z.object({
  code: z.string().trim().max(40).optional(), // kosong = otomatis
  name,
  categoryId: z.string().optional(), // dipakai bila sub kategori "-" (otomatis ke sub "Umum" = kode kategori + 00)
  subCategoryId: z.string().optional().default(''),
  baseUnit: z.string().trim().min(1).max(40),
  barcode: z.string().trim().max(60).optional(),
  productType: z.enum(['RETAIL', 'GROSIR']).optional(),
  allowWarung: z.boolean().optional(),
  description: z.string().max(1000).optional().nullable(),
  imageUrl: z.string().max(600_000).regex(/^data:image\/(png|jpe?g|webp);base64,/, 'Format foto tidak valid').optional().nullable(),
  units: z.array(unitPriceSchema).min(1, 'Minimal satu satuan'),
});
const branchPriceSchema = z.object({ branchId: z.string().min(1), units: z.array(z.object({ unitName: z.string().min(1), priceRetail: rp.nullable(), priceWarung: rp.nullable(), priceRekan: rp.nullable(), grosirMinQty: z.number().int().min(0).nullable(), priceGrosir: rp.nullable() })) });

/** Satuan dasar harus conversion 1, nama satuan unik, harga grosir konsisten, harga rekan >= modal. */
function normalizeUnits(baseUnit: string, units: z.infer<typeof productSchema>['units']) {
  const names = new Set<string>();
  const out = units.map((u) => {
    const key = u.unitName.toLowerCase();
    if (names.has(key)) throw new BadRequestException(`Satuan ganda: ${u.unitName}`);
    names.add(key);
    const isBase = u.unitName.toLowerCase() === baseUnit.toLowerCase();
    if (isBase && u.conversion !== 1) throw new BadRequestException('Satuan dasar harus berisi 1');
    if (u.grosirMinQty > 0 && u.priceGrosir <= 0) throw new BadRequestException(`Harga grosir ${u.unitName} wajib diisi`);
    const priceRekan = u.priceRekan > 0 ? u.priceRekan : defaultRekanPrice(u.costPrice);
    if (priceRekan < u.costPrice) throw new BadRequestException(`Harga rekan ${u.unitName} di bawah modal`);
    return { ...u, priceRekan };
  });
  if (![...names].includes(baseUnit.toLowerCase())) throw new BadRequestException('Satuan dasar harus ada di daftar satuan');
  return out;
}

@Controller('master')
export class MasterController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private async dup<T>(fn: () => Promise<T>, label: string): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new BadRequestException(`${label} sudah ada`);
      if ((e as { code?: string }).code === 'P2025') throw new NotFoundException('Data tidak ditemukan');
      throw e;
    }
  }

  // ---- Kategori ----
  /** Kategori lama tanpa kode diberi kode 3 digit berurutan (dari awalan sub kategorinya bila ada). */
  @Get('categories') async categories() {
    const rows = await this.prisma.category.findMany({ orderBy: { name: 'asc' }, include: { subs: { select: { code: true } } } });
    let next = Math.max(100, ...rows.map((c) => Number(c.code ?? 0)));
    for (const c of rows.filter((x) => !x.code)) {
      const fromSub = c.subs[0]?.code.slice(0, 3);
      const code = fromSub && !rows.some((x) => x.code === fromSub) ? fromSub : String(++next);
      await this.prisma.category.update({ where: { id: c.id }, data: { code } }); c.code = code; next = Math.max(next, Number(code));
    }
    return rows.map(({ subs, ...c }) => ({ ...c, subCount: subs.length }));
  }
  @UseGuards(MasterEditGuard) @Post('categories')
  async addCategory(@Body(new ZodPipe(categorySchema)) b: z.infer<typeof categorySchema>, @CurrentUser() u: SessionUser) {
    const codes = (await this.prisma.category.findMany({ select: { code: true } })).map((c) => Number(c.code)).filter((n) => n > 0);
    const code = String(codes.length ? Math.max(...codes) + 1 : 101);
    const r = await this.dup(() => this.prisma.category.create({ data: { ...b, code } }), 'Kategori');
    await this.audit.log({ action: 'master.category.create', userId: u.id, entity: 'Category', entityId: r.id });
    return r;
  }
  @UseGuards(MasterEditGuard) @Patch('categories/:id')
  editCategory(@Param('id') id: string, @Body(new ZodPipe(categorySchema.partial().extend(archiveSchema.partial().shape))) b: Partial<{ name: string; description: string | null; isActive: boolean }>) {
    return this.dup(() => this.prisma.category.update({ where: { id }, data: b }), 'Kategori');
  }

  // ---- Sub kategori ----
  @Get('sub-categories') subs(@Query('categoryId') categoryId?: string) {
    return this.prisma.subCategory.findMany({ where: categoryId ? { categoryId } : {}, orderBy: { code: 'asc' } });
  }
  @UseGuards(MasterEditGuard) @Post('sub-categories')
  async addSub(@Body(new ZodPipe(subSchema)) b: z.infer<typeof subSchema>) {
    let code = b.code;
    if (!code) {
      const cat = await this.prisma.category.findUnique({ where: { id: b.categoryId } });
      if (!cat?.code) throw new BadRequestException('Kategori belum punya kode');
      const used = (await this.prisma.subCategory.findMany({ where: { code: { startsWith: cat.code } }, select: { code: true } })).map((x) => Number(x.code.slice(cat.code!.length)));
      code = cat.code + String((used.length ? Math.max(...used) : 0) + 1).padStart(2, '0');
    }
    return this.dup(() => this.prisma.subCategory.create({ data: { ...b, code: code! } }), 'Sub kategori');
  }
  @UseGuards(MasterEditGuard) @Patch('sub-categories/:id')
  editSub(@Param('id') id: string, @Body(new ZodPipe(subSchema.pick({ name: true, description: true }).partial().extend(archiveSchema.partial().shape))) b: Partial<{ name: string; description: string | null; isActive: boolean }>) {
    return this.dup(() => this.prisma.subCategory.update({ where: { id }, data: b }), 'Sub kategori');
  }

  // ---- Satuan ----
  @Get('units') units() { return this.prisma.unit.findMany({ orderBy: { name: 'asc' } }); }
  @UseGuards(MasterEditGuard) @Post('units')
  addUnit(@Body(new ZodPipe(unitSchema)) b: z.infer<typeof unitSchema>) { return this.dup(() => this.prisma.unit.create({ data: b }), 'Satuan'); }
  @UseGuards(MasterEditGuard) @Patch('units/:id')
  editUnit(@Param('id') id: string, @Body(new ZodPipe(unitSchema.pick({ name: true, description: true }).partial().extend(archiveSchema.partial().shape))) b: Partial<{ name: string; description: string | null; isActive: boolean }>) {
    return this.dup(() => this.prisma.unit.update({ where: { id }, data: b }), 'Satuan');
  }

  // ---- Supplier ----
  @Get('suppliers') suppliers() { return this.prisma.supplier.findMany({ orderBy: { name: 'asc' } }); }
  @UseGuards(MasterEditGuard) @Post('suppliers')
  async addSupplier(@Body(new ZodPipe(supplierSchema)) b: z.infer<typeof supplierSchema>) {
    if (b.phone) { const d = await this.prisma.supplier.findFirst({ where: { phone: b.phone } }); if (d) throw new BadRequestException(`Telepon sudah dipakai ${d.name}`); }
    const nums = (await this.prisma.supplier.findMany({ select: { code: true } })).map((x) => Number((x.code ?? '').replace(/\D/g, ''))).filter((n) => n > 0);
    const code = `SUP-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0')}`;
    return this.dup(() => this.prisma.supplier.create({ data: { ...b, code } }), 'Supplier');
  }
  @UseGuards(MasterEditGuard) @Patch('suppliers/:id')
  editSupplier(@Param('id') id: string, @Body(new ZodPipe(supplierSchema.partial().extend(archiveSchema.partial().shape))) b: Partial<z.infer<typeof supplierSchema>> & { isActive?: boolean }) {
    return this.dup(() => this.prisma.supplier.update({ where: { id }, data: b }), 'Supplier');
  }

  // ---- Master sederhana (bank, kategori konsumen, metode bayar, dst) ----
  @Get('items') items(@Query('kind') kind?: string) {
    return this.prisma.masterItem.findMany({ where: kind && (kinds as readonly string[]).includes(kind) ? { kind: kind as (typeof kinds)[number] } : {}, orderBy: [{ kind: 'asc' }, { name: 'asc' }] });
  }
  @UseGuards(MasterEditGuard) @Post('items')
  addItem(@Body(new ZodPipe(itemSchema)) b: z.infer<typeof itemSchema>) {
    return this.dup(() => this.prisma.masterItem.create({ data: { kind: b.kind, name: b.name, extra: (b.extra ?? undefined) as never } }), 'Data');
  }
  @UseGuards(MasterEditGuard) @Patch('items/:id')
  editItem(@Param('id') id: string, @Body(new ZodPipe(itemEditSchema)) b: z.infer<typeof itemEditSchema>) {
    return this.dup(() => this.prisma.masterItem.update({ where: { id }, data: { ...b, extra: (b.extra ?? undefined) as never } }), 'Data');
  }

  /** Hapus master: permanen bila belum dipakai, selain itu diarsipkan supaya riwayat tetap utuh. */
  @UseGuards(MasterEditGuard) @Post(':entity/:id/delete')
  async removeMaster(@Param('entity') entity: string, @Param('id') id: string) {
    const p = this.prisma;
    const map: Record<string, { used: () => Promise<number>; del: () => Promise<unknown>; arc: () => Promise<unknown> }> = {
      categories: { used: () => p.subCategory.count({ where: { categoryId: id } }), del: () => p.category.delete({ where: { id } }), arc: () => p.category.update({ where: { id }, data: { isActive: false } }) },
      'sub-categories': { used: () => p.product.count({ where: { subCategoryId: id } }), del: () => p.subCategory.delete({ where: { id } }), arc: () => p.subCategory.update({ where: { id }, data: { isActive: false } }) },
      units: { used: async () => { const u = await p.unit.findUnique({ where: { id } }); return u ? p.productUnit.count({ where: { unitName: u.name } }) : 0; }, del: () => p.unit.delete({ where: { id } }), arc: () => p.unit.update({ where: { id }, data: { isActive: false } }) },
      suppliers: { used: () => p.purchaseOrder.count({ where: { supplierId: id } }), del: () => p.supplier.delete({ where: { id } }), arc: () => p.supplier.update({ where: { id }, data: { isActive: false } }) },
      items: { used: async () => { const it = await p.masterItem.findUnique({ where: { id } }); if (it?.kind === 'KATEGORI_PENGELUARAN' && it.name === 'Stok Tidak Layak Jual') throw new BadRequestException('Kategori sistem tidak bisa dihapus'); return it?.kind === 'KATEGORI_PENGELUARAN' ? p.expense.count({ where: { category: it.name } }) : 0; }, del: () => p.masterItem.delete({ where: { id } }), arc: () => p.masterItem.update({ where: { id }, data: { isActive: false } }) },
    };
    const m = map[entity]; if (!m) throw new NotFoundException('Data tidak dikenal');
    if (await m.used()) { await m.arc(); return { archived: true }; }
    await m.del(); return { deleted: true };
  }

  // ---- Barang ----
  @Get('products/:id/detail') async product(@Param('id') id: string) {
    const p = await this.prisma.product.findUnique({ where: { id }, include: { units: true } });
    if (!p) throw new NotFoundException('Barang tidak ditemukan');
    return p;
  }
  @Get('products') async products(@Query('q') q?: string, @Query('subCategoryId') sub?: string) {
    const rows = await this.prisma.product.findMany({
      where: {
        ...(sub ? { subCategoryId: sub } : {}),
        ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { code: { contains: q } }, { barcode: q }] } : {}),
      },
      include: { units: true },
      orderBy: { name: 'asc' },
      take: 200,
    });
    // Foto tidak dikirim di daftar (berat); ambil lewat GET products/:id.
    return rows.map(({ imageUrl, ...p }) => ({ ...p, hasImage: !!imageUrl }));
  }
  /** Kode berikutnya (mode otomatis) untuk pratinjau di form. */
  @Get('products/next-code') async nextCode(@Query('subCategoryId') subId: string, @Query('baseUnit') baseUnit: string) {
    return { code: await this.genCode(subId, baseUnit) };
  }
  /** Sub kategori "-": pakai/buat sub "Umum" dengan kode = 3 digit kategori + 00. */
  private async defaultSub(categoryId?: string) {
    if (!categoryId) throw new BadRequestException('Pilih kategori');
    const subs = await this.prisma.subCategory.findMany({ where: { categoryId }, orderBy: { code: 'asc' } });
    if (subs.length === 0) throw new BadRequestException('Kategori ini belum punya sub kategori. Buat dulu di Kategori Barang.');
    const code = `${subs[0]!.code.slice(0, 3)}00`;
    const hit = subs.find((x) => x.code === code);
    if (hit) return hit.id;
    return (await this.prisma.subCategory.create({ data: { categoryId, code, name: 'Umum' } })).id;
  }
  @Get('products/next-code-cat') async nextCodeCat(@Query('categoryId') c: string, @Query('baseUnit') u: string) {
    const subs = await this.prisma.subCategory.findMany({ where: { categoryId: c }, orderBy: { code: 'asc' }, take: 1 });
    if (!subs[0]) return { code: '' };
    const unit = await this.prisma.unit.findFirst({ where: { name: { equals: u, mode: 'insensitive' } } });
    if (!unit) return { code: '' };
    const prefix = `${subs[0].code.slice(0, 3)}00${unit.code}`;
    const existing = await this.prisma.product.findMany({ where: { code: { startsWith: prefix } }, select: { code: true } });
    return { code: autoProductCode(`${subs[0].code.slice(0, 3)}00`, unit.code, nextSeq(existing.map((e) => e.code), prefix)) };
  }
  /** Harga khusus cabang. */
  @Get('products/:id/branch-prices') branchPrices(@Param('id') id: string) { return this.prisma.productBranchPrice.findMany({ where: { productId: id } }); }
  @UseGuards(MasterEditGuard) @Put('products/:id/branch-prices')
  async saveBranchPrices(@Param('id') id: string, @Body(new ZodPipe(branchPriceSchema)) b: z.infer<typeof branchPriceSchema>) {
    await this.prisma.$transaction(async (tx) => {
      await tx.productBranchPrice.deleteMany({ where: { productId: id, branchId: b.branchId } });
      const rows = b.units.filter((u) => [u.priceRetail, u.priceWarung, u.priceRekan, u.grosirMinQty, u.priceGrosir].some((v) => v !== null));
      if (rows.length) await tx.productBranchPrice.createMany({ data: rows.map((u) => ({ ...u, productId: id, branchId: b.branchId })) });
    });
    return this.branchPrices(id);
  }
  private async genCode(subId: string, baseUnit: string) {
    const sub = await this.prisma.subCategory.findUnique({ where: { id: subId } });
    if (!sub) throw new BadRequestException('Sub kategori tidak ditemukan');
    const unit = await this.prisma.unit.findFirst({ where: { name: { equals: baseUnit, mode: 'insensitive' } } });
    if (!unit) throw new BadRequestException('Satuan dasar belum ada di Master Satuan');
    const prefix = `${sub.code}${unit.code}`;
    const existing = await this.prisma.product.findMany({ where: { code: { startsWith: prefix } }, select: { code: true } });
    return autoProductCode(sub.code, unit.code, nextSeq(existing.map((e) => e.code), prefix));
  }
  @UseGuards(MasterEditGuard) @Post('products')
  async addProduct(@Body(new ZodPipe(productSchema)) b: z.infer<typeof productSchema>, @CurrentUser() u: SessionUser) {
    const units = normalizeUnits(b.baseUnit, b.units);
    const subId = b.subCategoryId || (await this.defaultSub(b.categoryId));
    const code = b.code || (await this.genCode(subId, b.baseUnit));
    const r = await this.dup(
      () => this.prisma.product.create({ data: { code, name: b.name, subCategoryId: subId, baseUnit: b.baseUnit, barcode: b.barcode, productType: b.productType, allowWarung: b.allowWarung, description: b.description, imageUrl: b.imageUrl, units: { create: units } }, include: { units: true } }),
      'Kode produk',
    );
    await this.audit.log({ action: 'master.product.create', userId: u.id, entity: 'Product', entityId: r.id });
    return r;
  }
  @UseGuards(MasterEditGuard) @Patch('products/:id')
  async editProduct(@Param('id') id: string, @Body(new ZodPipe(productSchema.omit({ code: true }).partial().extend(archiveSchema.partial().shape))) b: Partial<Omit<z.infer<typeof productSchema>, 'code'>> & { isActive?: boolean }) {
    const { units, categoryId: _c, ...rest0 } = b;
    const rest = { ...rest0, ...(rest0.subCategoryId === '' ? { subCategoryId: undefined } : {}) };
    const cur = await this.prisma.product.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException('Barang tidak ditemukan');
    const norm = units ? normalizeUnits(rest.baseUnit ?? cur.baseUnit, units) : undefined;
    // Satuan dasar diganti ke satuan yang lebih kecil (mis. dus → pcs, 1 dus = 10 pcs): semua angka stok yang
    // tersimpan dalam satuan dasar lama dikali isi satuan lama (k), supaya jumlah barang fisik tetap sama.
    let k = 1;
    if (norm && (rest.baseUnit ?? cur.baseUnit).toLowerCase() !== cur.baseUnit.toLowerCase()) {
      const old = norm.find((u) => u.unitName.toLowerCase() === cur.baseUnit.toLowerCase());
      const used = await this.prisma.stockMovement.count({ where: { productId: id } });
      if (!old) { if (used) throw new BadRequestException(`Satuan dasar lama (${cur.baseUnit}) masih dipakai di riwayat stok, jangan dihapus. Tambahkan satuan baru saja.`); }
      else if (old.conversion < 1 || !Number.isInteger(old.conversion)) throw new BadRequestException('Isi satuan tidak valid');
      else k = old.conversion;
    }
    return this.prisma.$transaction(async (tx) => {
      if (norm) await tx.productUnit.deleteMany({ where: { productId: id } });
      if (k > 1) {
        await tx.$executeRaw`UPDATE "StockBalance" SET "onHand" = "onHand" * ${k}, "reserved" = "reserved" * ${k}, "minLevel" = "minLevel" * ${k}, "maxLevel" = "maxLevel" * ${k} WHERE "productId" = ${id}`;
        await tx.$executeRaw`UPDATE "StockMovement" SET "qty" = "qty" * ${k}, "balanceAfter" = "balanceAfter" * ${k} WHERE "productId" = ${id}`;
        await tx.$executeRaw`UPDATE "StockReservation" SET "qty" = "qty" * ${k} WHERE "productId" = ${id}`;
        await tx.$executeRaw`UPDATE "StockTransferLine" SET "qty" = "qty" * ${k}, "receivedQty" = "receivedQty" * ${k} WHERE "productId" = ${id}`;
        await tx.$executeRaw`UPDATE "PurchaseOrderLine" SET "conversion" = "conversion" * ${k} WHERE "productId" = ${id}`;
        await tx.$executeRaw`UPDATE "SaleLine" SET "conversion" = "conversion" * ${k} WHERE "productId" = ${id}`;
        await tx.$executeRaw`UPDATE "UrmEntry" SET "stockOld" = "stockOld" * ${k}, "oldCost" = ROUND("oldCost"::numeric / ${k}), "newCost" = ROUND("newCost"::numeric / ${k}) WHERE "productId" = ${id}`;
        const scale = (o: Record<string, unknown>, keys: string[], f: (n: number) => number) => { for (const key of keys) if (typeof o[key] === 'number') o[key] = f(o[key] as number); };
        for (const c of await tx.stockCount.findMany({ select: { id: true, lines: true } })) {
          const ls = c.lines as Record<string, unknown>[]; let hit = false;
          for (const l of ls ?? []) if (l.productId === id) { scale(l, ['system', 'counted'], (n) => n * k); hit = true; }
          if (hit) await tx.stockCount.update({ where: { id: c.id }, data: { lines: ls as never } });
        }
        for (const sn of await tx.stockSnapshot.findMany({ select: { id: true, rows: true } })) {
          const rs = sn.rows as Record<string, unknown>[]; let hit = false;
          for (const r of rs ?? []) if (r.id === id) { scale(r, ['onHand', 'reserved', 'available', 'min', 'max'], (n) => n * k); scale(r, ['modal'], (n) => Math.round(n / k)); r.baseUnit = rest.baseUnit; hit = true; }
          if (hit) await tx.stockSnapshot.update({ where: { id: sn.id }, data: { rows: rs as never } });
        }
      }
      return tx.product.update({ where: { id }, data: { ...rest, ...(norm ? { units: { create: norm } } : {}) }, include: { units: true } });
    }, { timeout: 60_000 });
  }
}

/** Foto produk sebagai file gambar biasa (publik, di-cache browser) supaya katalog kasir/kiosk/toko tetap ringan. */
@Controller('img')
export class ProductImageController {
  constructor(private readonly prisma: PrismaService) {}
  @Public() @Get('product/:id')
  async image(@Param('id') id: string, @Res() res: { status: (n: number) => { end: () => void }; setHeader: (k: string, v: string) => void; end: (b: Buffer) => void }) {
    const p = await this.prisma.product.findUnique({ where: { id }, select: { imageUrl: true } });
    const m = p?.imageUrl?.match(/^data:(image\/[a-z+]+);base64,(.+)$/);
    if (!m) return res.status(404).end();
    res.setHeader('Content-Type', m[1]!);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); // URL memuat versi (?v=updatedAt)
    res.end(Buffer.from(m[2]!, 'base64'));
  }
}

@Module({ controllers: [MasterController, ProductImageController], providers: [MasterEditGuard] })
export class MasterModule {}
