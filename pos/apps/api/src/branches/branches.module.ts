import { BadRequestException, Body, Controller, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles } from '../common/decorators';
import { visibleBranchIds } from '../common/access';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

const branchSchema = z.object({
  code: z.string().trim().min(1, 'Kode wajib diisi').max(20),
  name: z.string().trim().min(1, 'Nama wajib diisi').max(80).transform((v) => v.replace(/^2M Sembako\s*-\s*/i, '')),
  type: z.enum(['RETAIL', 'DISTRIBUTOR', 'PABRIK']),
  phone: z.string().trim().max(30).optional().nullable(),
  foundedAt: z.coerce.date().optional().nullable(),
  bankName: z.string().trim().max(60).optional().nullable(),
  bankAccount: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().optional(),
});
const copySchema = z.object({ from: z.string().min(1), to: z.string().min(1), prices: z.boolean(), minmax: z.boolean() });

@Controller('branches')
export class BranchesController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Daftar cabang yang boleh dilihat user yang login. Nama disimpan dengan awalan "2M Sembako - ". */
  @Get()
  list(@CurrentUser() user: SessionUser) {
    const ids = visibleBranchIds(user);
    return this.prisma.branch.findMany({ where: ids ? { id: { in: ids } } : {}, orderBy: { code: 'asc' } });
  }

  @Roles('SUPERADMIN') @Post()
  async create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(branchSchema)) b: z.infer<typeof branchSchema>) {
    const dup = await this.prisma.branch.findFirst({ where: { OR: [{ code: b.code }, { name: `2M Sembako - ${b.name}` }] } });
    if (dup) throw new BadRequestException(dup.code === b.code ? 'Kode cabang sudah dipakai' : 'Nama cabang sudah dipakai');
    const r = await this.prisma.branch.create({ data: { ...b, name: `2M Sembako - ${b.name}` } });
    await this.audit.log({ action: 'branch.create', userId: u.id, entity: 'Branch', entityId: r.id });
    return r;
  }
  @Roles('SUPERADMIN') @Patch(':id')
  async edit(@CurrentUser() u: SessionUser, @Param('id') id: string, @Body(new ZodPipe(branchSchema.partial())) b: Partial<z.infer<typeof branchSchema>>) {
    if (b.code) { const dup = await this.prisma.branch.findFirst({ where: { code: b.code, NOT: { id } } }); if (dup) throw new BadRequestException('Kode cabang sudah dipakai'); }
    const r = await this.prisma.branch.update({ where: { id }, data: { ...b, ...(b.name ? { name: `2M Sembako - ${b.name}` } : {}) } });
    await this.audit.log({ action: 'branch.update', userId: u.id, entity: 'Branch', entityId: id, data: { fields: Object.keys(b) } });
    return r;
  }
  /** Hapus permanen hanya bila belum dipakai; selain itu arsipkan. */
  @Roles('SUPERADMIN') @Post(':id/delete')
  async remove(@Param('id') id: string) {
    const used = (await this.prisma.sale.count({ where: { branchId: id } })) + (await this.prisma.stockMovement.count({ where: { branchId: id } })) + (await this.prisma.userBranch.count({ where: { branchId: id } }));
    if (used) { await this.prisma.branch.update({ where: { id }, data: { isActive: false } }); return { archived: true }; }
    await this.prisma.branch.delete({ where: { id } });
    return { deleted: true };
  }
  /** Selisih harga cabang vs harga pusat (Master Barang): baris yang akan berubah bila disinkron. */
  @Roles('SUPERADMIN') @Get(':id/price-diff')
  async priceDiff(@Param('id') id: string) {
    const ovs = await this.prisma.productBranchPrice.findMany({ where: { branchId: id }, include: { product: { select: { code: true, name: true, isActive: true, units: true } } } });
    const F = [['priceRetail', 'Retail'], ['priceWarung', 'Warung/Agen'], ['priceRekan', 'Rekan'], ['priceGrosir', 'Grosir'], ['grosirMinQty', 'Min. grosir']] as const;
    const rows: { productId: string; code: string; name: string; unitName: string; field: string; cabang: number; pusat: number }[] = [];
    for (const o of ovs) {
      const u = o.product.units.find((x) => x.unitName === o.unitName);
      for (const [k, label] of F) {
        const v = o[k];
        if (v === null || v === undefined) continue;
        const pusat = u ? u[k] : 0;
        if (v !== pusat) rows.push({ productId: o.productId, code: o.product.code, name: o.product.name, unitName: o.unitName, field: label, cabang: v, pusat });
      }
    }
    rows.sort((a, b) => a.name.localeCompare(b.name) || a.unitName.localeCompare(b.unitName));
    return { overrides: ovs.length, products: new Set(rows.map((r) => r.productId)).size, rows };
  }

  /** Sinkron ke pusat: hapus semua harga khusus cabang ini, sehingga kasir/kiosk/toko memakai harga & nama Master Barang. */
  @Roles('SUPERADMIN') @Post(':id/sync-prices')
  async syncPrices(@CurrentUser() u: SessionUser, @Param('id') id: string) {
    const br = await this.prisma.branch.findUnique({ where: { id } });
    if (!br) throw new BadRequestException('Cabang tidak ditemukan');
    const r = await this.prisma.productBranchPrice.deleteMany({ where: { branchId: id } });
    await this.audit.log({ action: 'branch.sync_prices', userId: u.id, entity: 'Branch', entityId: id, data: { removedOverrides: r.count } });
    return { removed: r.count };
  }

  /** Salin harga khusus & level min/max dari cabang lain (stok tidak ikut). */
  @Roles('SUPERADMIN') @Post('copy')
  async copy(@Body(new ZodPipe(copySchema)) b: z.infer<typeof copySchema>) {
    if (b.from === b.to) throw new BadRequestException('Cabang asal dan tujuan harus berbeda');
    let prices = 0, mm = 0;
    if (b.prices) {
      const src = await this.prisma.productBranchPrice.findMany({ where: { branchId: b.from } });
      await this.prisma.productBranchPrice.deleteMany({ where: { branchId: b.to } });
      if (src.length) await this.prisma.productBranchPrice.createMany({ data: src.map(({ id: _i, ...x }) => ({ ...x, branchId: b.to })) });
      prices = new Set(src.map((x) => x.productId)).size;
    }
    if (b.minmax) {
      const src = await this.prisma.stockBalance.findMany({ where: { branchId: b.from }, select: { productId: true, minLevel: true, maxLevel: true } });
      for (const x of src) await this.prisma.stockBalance.upsert({ where: { branchId_productId: { branchId: b.to, productId: x.productId } }, create: { branchId: b.to, productId: x.productId, minLevel: x.minLevel, maxLevel: x.maxLevel }, update: { minLevel: x.minLevel, maxLevel: x.maxLevel } });
      mm = src.length;
    }
    return { prices, minmax: mm };
  }
}

@Module({ controllers: [BranchesController] })
export class BranchesModule {}
