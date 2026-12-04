import { Body, Controller, Delete, Get, Module, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles, RequireAction } from '../common/decorators';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { StockModule } from '../stock/stock.module';
import { SalesService } from './sales.service';

const id = z.string().min(1);
const method = z.enum(['TUNAI', 'QRIS', 'TRANSFER', 'PIUTANG']);
const saleSchema = z.object({
  clientUuid: z.string().uuid(),
  branchId: id,
  customerId: id.optional(),
  discount: z.number().int().min(0).optional(),
  qrisRef: z.string().max(60).optional(),
  lines: z.array(z.object({ productId: id, unitName: z.string().min(1), qty: z.number().int().positive(), overridePrice: z.number().int().min(0).optional() })).min(1).max(300),
  payments: z.array(z.object({ method, amount: z.number().int().positive() })).min(1).max(4),
});
const syncSchema = z.object({
  sales: z.array(saleSchema.extend({ offlineNo: z.string().min(3).max(40), at: z.coerce.date() })).min(1).max(100),
});
const customerSchema = z.object({ name: z.string().trim().min(1).max(120), phone: z.string().trim().regex(/^\d{8,15}$/, 'Nomor HP 8-15 digit').optional(), category: z.enum(['KONSUMEN', 'WARUNG', 'REKAN']).default('KONSUMEN'), address: z.string().trim().max(300).optional(), note: z.string().trim().max(300).optional(), creditLimit: z.number().int().min(0).optional(), dueDays: z.number().int().min(0).optional() });
const openSchema = z.object({ branchId: id, terminal: z.string().trim().min(1).max(20), openingCash: z.number().int().min(0) });
const moveSchema = z.object({ type: z.enum(['MASUK', 'KELUAR', 'SETOR']), amount: z.number().int().positive(), note: z.string().max(200).optional() });
const heldSchema = z.object({ branchId: id, terminal: z.string().trim().min(1).max(20), customer: z.unknown().optional(), cart: z.unknown(), total: z.number().int().min(0), lines: z.array(z.object({ productId: id, qty: z.number().int().positive() })).min(1).max(200) });
const closeSchema = z.object({ countedCash: z.number().int().min(0), reason: z.string().max(300).optional(), leftInDrawer: z.number().int().min(0).optional(), pin: z.string().max(20).optional() });
const voidSchema = z.object({ reason: z.string().trim().min(3, 'Alasan wajib diisi').max(300) });
const returnSchema = z.object({ items: z.array(z.object({ lineId: id, qty: z.number().int().positive(), damaged: z.boolean().optional() })).min(1), refundMethod: z.enum(['TUNAI', 'QRIS', 'TRANSFER']), reason: z.string().trim().min(3).max(300) });

@Controller('sales')
export class SalesController {
  constructor(private readonly s: SalesService) {}

  @Get('catalog') catalog(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Query('q') q?: string) { return this.s.catalog(u, branchId, q); }
  @Get('shifts/current') current(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string) { return this.s.currentShift(u, branchId); }

  @Get('partner-branches') partners() { return this.s.partnerBranches(); }
  @Get('customers') customers(@Query('q') q: string) { return this.s.searchCustomers(q ?? ''); }
  @RequireAction('transactions.sell') @Post('customers/branch/:branchId')
  branchCustomer(@CurrentUser() u: SessionUser, @Param('branchId') bid: string) { return this.s.branchCustomer(u, bid); }
  @RequireAction('transactions.sell') @Post('customers')
  addCustomer(@Body(new ZodPipe(customerSchema)) b: z.infer<typeof customerSchema>) { return this.s.createCustomer(b); }

  @RequireAction('transactions.sell') @Post('held')
  hold(@CurrentUser() u: SessionUser, @Body(new ZodPipe(heldSchema)) b: z.infer<typeof heldSchema>) { return this.s.holdSale(u, b); }
  @Get('held') held(@CurrentUser() u: SessionUser, @Query('branchId') bid?: string) { return this.s.listHeld(u, bid); }
  @RequireAction('transactions.sell') @Delete('held/:id')
  dropHeld(@CurrentUser() u: SessionUser, @Param('id') hid: string) { return this.s.dropHeld(u, hid); }

  @RequireAction('transactions.sell') @Post('shifts/open')
  open(@CurrentUser() u: SessionUser, @Body(new ZodPipe(openSchema)) b: z.infer<typeof openSchema>) { return this.s.openShift(u, b); }
  @Get('shifts/:id/x') x(@CurrentUser() u: SessionUser, @Param('id') sid: string) { return this.s.reportX(u, sid); }
  @RequireAction('transactions.sell') @Post('shifts/:id/cash')
  cash(@CurrentUser() u: SessionUser, @Param('id') sid: string, @Body(new ZodPipe(moveSchema)) b: z.infer<typeof moveSchema>) { return this.s.cashMove(u, sid, b.type, b.amount, b.note); }
  @RequireAction('transactions.sell') @Post('shifts/:id/close')
  close(@CurrentUser() u: SessionUser, @Param('id') sid: string, @Body(new ZodPipe(closeSchema)) b: z.infer<typeof closeSchema>) { return this.s.closeShift(u, sid, b.countedCash, b.reason, b.leftInDrawer, b.pin); }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Get('shifts') shifts(@CurrentUser() u: SessionUser, @Query('branchId') bid?: string) { return this.s.listShifts(u, bid); }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Get('shifts/:id/detail') shiftDetail(@CurrentUser() u: SessionUser, @Param('id') sid: string) { return this.s.shiftDetail(u, sid); }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Post('shifts/:id/verify') verify(@CurrentUser() u: SessionUser, @Param('id') sid: string, @Body() b: { note?: string }) { return this.s.verifyShift(u, sid, typeof b?.note === 'string' ? b.note.slice(0, 300) : undefined); }
  @Get('shifts/last-left') lastLeft(@CurrentUser() u: SessionUser, @Query('branchId') bid: string, @Query('terminal') t: string) { return this.s.lastLeft(u, bid, t ?? ''); }

  @RequireAction('transactions.sell') @Post()
  sell(@CurrentUser() u: SessionUser, @Body(new ZodPipe(saleSchema)) b: z.infer<typeof saleSchema>) { return this.s.sell(u, b); }
  @RequireAction('transactions.sell') @Post('sync')
  sync(@CurrentUser() u: SessionUser, @Body(new ZodPipe(syncSchema)) b: z.infer<typeof syncSchema>) { return this.s.sync(u, b.sales); }
  @Roles('SUPERADMIN', 'KEPALA_CABANG') @Get('list') list(@CurrentUser() u: SessionUser, @Query('branchId') bid: string | undefined, @Query('from') from: string, @Query('to') to: string) { return this.s.listSales(u, { branchId: bid || undefined, from: new Date(from), to: new Date(to) }); }
  @Get() history(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string) { return this.s.history(u, branchId); }
  @Get(':id/invoice') invoice(@CurrentUser() u: SessionUser, @Param('id') sid: string) { return this.s.invoiceData(u, sid); }
  @RequireAction('transactions.return') @Post(':id/void')
  voidSale(@CurrentUser() u: SessionUser, @Param('id') sid: string, @Body(new ZodPipe(voidSchema)) b: z.infer<typeof voidSchema>) { return this.s.voidSale(u, sid, b.reason); }
  @RequireAction('transactions.return') @Post(':id/return')
  ret(@CurrentUser() u: SessionUser, @Param('id') sid: string, @Body(new ZodPipe(returnSchema)) b: z.infer<typeof returnSchema>) { return this.s.returnItems(u, sid, b.items, b.refundMethod, b.reason); }
}

@Module({ imports: [StockModule], controllers: [SalesController], providers: [SalesService] })
export class SalesModule {}
