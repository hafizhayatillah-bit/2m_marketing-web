import { BadRequestException, Body, Controller, ForbiddenException, Get, Module, Post, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { canAccessBranch } from '../common/access';
import { CurrentUser, RequireAction, Roles } from '../common/decorators';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { StockModule } from '../stock/stock.module';
import { StockService } from '../stock/stock.service';
import { CUSTOMER_HEADERS, PRODUCT_HEADERS, STOCK_HEADERS, parseCustomers, parseProducts, parseStock, type RowError } from './io-rules';

const importSchema = z.object({ file: z.string().min(10).max(14_000_000), dry: z.boolean().default(false) });
type Body_ = z.infer<typeof importSchema>;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function cellVal(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('result' in v) return (v as { result?: unknown }).result ?? '';
    if ('richText' in v) return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join('');
    if ('text' in v) return (v as { text: string }).text;
    if (v instanceof Date) return v.toISOString();
  }
  return v;
}

async function readRows(b64: string, cols: number): Promise<unknown[][]> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(Buffer.from(b64, 'base64') as unknown as ExcelJS.Buffer); } catch { throw new BadRequestException('File bukan Excel (.xlsx) yang valid'); }
  const ws = wb.worksheets[0];
  if (!ws) throw new BadRequestException('File Excel kosong');
  const rows: unknown[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => rows.push(Array.from({ length: cols }, (_, c) => cellVal(row.getCell(c + 1).value))));
  if (rows.length > 5001) throw new BadRequestException('Maksimal 5.000 baris per file');
  return rows;
}

async function toFile(res: Response, name: string, headers: readonly string[], data: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data');
  ws.addRow([...headers]).font = { bold: true };
  data.forEach((r) => ws.addRow(r));
  ws.columns.forEach((c) => { c.width = 20; });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  res.set({ 'Content-Type': XLSX, 'Content-Disposition': `attachment; filename="${name}.xlsx"` });
  return new StreamableFile(Buffer.from(await wb.xlsx.writeBuffer()));
}

@Controller('io')
export class IoController {
  constructor(private readonly prisma: PrismaService, private readonly stock: StockService, private readonly audit: AuditService) {}

  // ---------- Umum: baca Excel untuk import di halaman mana pun, dan buat Excel dari tabel yang tampil ----------
  @Post('parse')
  async parse(@Body(new ZodPipe(z.object({ file: z.string().min(10).max(14_000_000) }))) b: { file: string }) {
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(Buffer.from(b.file, 'base64') as unknown as ExcelJS.Buffer); } catch { throw new BadRequestException('File bukan Excel (.xlsx) yang valid. Simpan ulang sebagai .xlsx atau .csv'); }
    const ws = wb.worksheets[0];
    if (!ws) throw new BadRequestException('File Excel kosong');
    const cols = ws.columnCount, rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => rows.push(Array.from({ length: cols }, (_, c) => {
      const v = cellVal(row.getCell(c + 1).value);
      const t = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T00:00:00/.test(v) ? v.slice(0, 10) : String(v ?? '');
      return t.trim();
    })));
    if (rows.length > 5001) throw new BadRequestException('Maksimal 5.000 baris per file');
    return { rows };
  }

  @Post('xlsx')
  async xlsx(@Res({ passthrough: true }) res: Response, @Body(new ZodPipe(z.object({ name: z.string().trim().min(1).max(80), head: z.array(z.string().max(80)).min(1).max(60), rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))).max(20000) }))) b: { name: string; head: string[]; rows: (string | number | null)[][] }) {
    return toFile(res, b.name.replace(/[^\w.-]+/g, '-'), b.head, b.rows.map((r) => r.map((v) => v ?? '')));
  }

  // ---------- Barang ----------
  @Get('products/export')
  async exportProducts(@Res({ passthrough: true }) res: Response) {
    const ps = await this.prisma.product.findMany({ include: { units: true, subCategory: { select: { code: true } } }, orderBy: { code: 'asc' } });
    const rows = ps.flatMap((p) => p.units.map((u) => [p.code, p.name, p.subCategory.code, p.baseUnit, p.barcode ?? '', u.unitName, u.conversion, u.costPrice, u.priceRetail, u.priceWarung, u.priceRekan, u.grosirMinQty, u.priceGrosir]));
    return toFile(res, 'master-barang', PRODUCT_HEADERS, rows);
  }
  @Get('products/template')
  template(@Res({ passthrough: true }) res: Response) {
    return toFile(res, 'template-barang', PRODUCT_HEADERS, [['B001', 'Beras Premium', '10101', 'Kg', '', 'Kg', 1, 12000, 14000, 13500, '', 25, 13200], ['B001', 'Beras Premium', '10101', 'Kg', '', 'Karung', 25, 300000, 345000, 335000, '', 0, 0]]);
  }
  @Roles('SUPERADMIN') @Post('products/import')
  async importProducts(@CurrentUser() u: SessionUser, @Body(new ZodPipe(importSchema)) b: Body_) {
    const { items, errors } = parseProducts(await readRows(b.file, PRODUCT_HEADERS.length));
    const subs = new Map((await this.prisma.subCategory.findMany()).map((s) => [s.code, s.id]));
    const errs: RowError[] = [...errors];
    for (const p of items) if (!subs.has(p.subCode)) errs.push({ row: 0, message: `Produk ${p.code}: Sub Kategori ${p.subCode} belum ada` });
    if (errs.length > 0 || b.dry) return { ok: errs.length === 0, dry: b.dry, total: items.length, created: 0, updated: 0, errors: errs };
    let created = 0, updated = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const p of items) {
        const ex = await tx.product.findUnique({ where: { code: p.code } });
        const data = { name: p.name, subCategoryId: subs.get(p.subCode)!, baseUnit: p.baseUnit, barcode: p.barcode ?? null };
        if (ex) { await tx.productUnit.deleteMany({ where: { productId: ex.id } }); await tx.product.update({ where: { id: ex.id }, data: { ...data, units: { create: p.units } } }); updated++; }
        else { await tx.product.create({ data: { code: p.code, ...data, units: { create: p.units } } }); created++; }
      }
    }, { timeout: 120_000 });
    await this.audit.log({ action: 'io.products.import', userId: u.id, data: { created, updated } });
    return { ok: true, dry: false, total: items.length, created, updated, errors: [] };
  }

  // ---------- Stok ----------
  @Get('stock/export')
  async exportStock(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Res({ passthrough: true }) res: Response) {
    if (!canAccessBranch(u, branchId)) throw new ForbiddenException('Tidak punya akses ke cabang ini');
    const ps = await this.prisma.product.findMany({ orderBy: { code: 'asc' }, select: { id: true, code: true, name: true } });
    const bal = new Map((await this.prisma.stockBalance.findMany({ where: { branchId } })).map((b) => [b.productId, b.onHand]));
    return toFile(res, 'stok-cabang', STOCK_HEADERS, ps.map((p) => [p.code, p.name, bal.get(p.id) ?? 0]));
  }
  /** Import stok = "set stok fisik" per kode. Selisih dicatat sebagai penyesuaian (Superadmin). */
  @Roles('SUPERADMIN') @RequireAction('stock.adjust') @Post('stock/import')
  async importStock(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Body(new ZodPipe(importSchema)) b: Body_) {
    if (!canAccessBranch(u, branchId)) throw new ForbiddenException('Tidak punya akses ke cabang ini');
    const { items, errors } = parseStock(await readRows(b.file, STOCK_HEADERS.length));
    const prods = new Map((await this.prisma.product.findMany({ where: { code: { in: items.map((i) => i.code) } }, select: { id: true, code: true } })).map((p) => [p.code, p.id]));
    const bals = new Map((await this.prisma.stockBalance.findMany({ where: { branchId } })).map((x) => [x.productId, x]));
    const errs: RowError[] = [...errors];
    const plan: { productId: string; delta: number; code: string }[] = [];
    for (const it of items) {
      const pid = prods.get(it.code);
      if (!pid) { errs.push({ row: 0, message: `Kode ${it.code} tidak ditemukan` }); continue; }
      const cur = bals.get(pid);
      if (it.qty < (cur?.reserved ?? 0)) { errs.push({ row: 0, message: `${it.code}: stok baru ${it.qty} di bawah stok tertahan ${cur?.reserved}` }); continue; }
      const delta = it.qty - (cur?.onHand ?? 0);
      if (delta !== 0) plan.push({ productId: pid, delta, code: it.code });
    }
    if (errs.length > 0 || b.dry) return { ok: errs.length === 0, dry: b.dry, total: items.length, changed: plan.length, errors: errs };
    await this.prisma.$transaction(async (tx) => {
      for (const p of plan) await this.stock.move(tx, { branchId, productId: p.productId, delta: p.delta, type: 'PENYESUAIAN', note: 'Import Excel', userId: u.id });
    }, { timeout: 120_000 });
    await this.audit.log({ action: 'io.stock.import', userId: u.id, branchId, data: { changed: plan.length } });
    return { ok: true, dry: false, total: items.length, changed: plan.length, errors: [] };
  }

  // ---------- Konsumen ----------
  @RequireAction('finance.receive_receivable') @Get('customers/export')
  async exportCustomers(@Res({ passthrough: true }) res: Response) {
    const cs = await this.prisma.customer.findMany({ where: { cabRefId: null }, orderBy: { name: 'asc' } });
    const L = { KONSUMEN: 'Konsumen', WARUNG: 'Warung', REKAN: 'Rekan' } as const;
    return toFile(res, 'data-konsumen', CUSTOMER_HEADERS, cs.map((c) => [c.name, c.phone ?? '', L[c.category], c.creditLimit, c.dueDays]));
  }
  @RequireAction('finance.receive_receivable') @Post('customers/import')
  async importCustomers(@CurrentUser() u: SessionUser, @Body(new ZodPipe(importSchema)) b: Body_) {
    const { items, errors } = parseCustomers(await readRows(b.file, CUSTOMER_HEADERS.length));
    if (errors.length > 0 || b.dry) return { ok: errors.length === 0, dry: b.dry, total: items.length, created: 0, updated: 0, errors };
    let created = 0, updated = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const c of items) {
        const ex = c.phone ? await tx.customer.findUnique({ where: { phone: c.phone } }) : null;
        if (ex) { await tx.customer.update({ where: { id: ex.id }, data: c }); updated++; } else { await tx.customer.create({ data: c }); created++; }
      }
    }, { timeout: 120_000 });
    await this.audit.log({ action: 'io.customers.import', userId: u.id, data: { created, updated } });
    return { ok: true, dry: false, total: items.length, created, updated, errors: [] };
  }
}

@Module({ imports: [StockModule], controllers: [IoController] })
export class IoModule {}
