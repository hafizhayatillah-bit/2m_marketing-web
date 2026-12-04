import { Body, Controller, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, RequireAction } from '../common/decorators';
import { ZodPipe } from '../common/zod-pipe';
import type { SessionUser } from '../auth/session-user';
import { AuditService } from '../audit/audit.service';
import { StockModule } from '../stock/stock.module';
import { PurchaseService } from './purchase.service';

const id = z.string().min(1);
const createSchema = z.object({
  branchId: id,
  supplierId: id.optional(),
  fromBranchId: id.optional(),
  dueDays: z.number().int().min(0).max(365).default(0),
  note: z.string().max(300).optional(),
  poDate: z.coerce.date().optional(), expectedAt: z.coerce.date().optional(), contact: z.string().max(120).optional(), address: z.string().max(300).optional(),
  lines: z.array(z.object({ productId: id, unitName: z.string().min(1), qty: z.number().int().positive(), unitCost: z.number().int().min(0), sellPrice: z.number().int().min(0).optional(), note: z.string().max(200).optional() })).min(1).max(200),
});
const rejectSchema = z.object({ reason: z.string().trim().min(3, 'Alasan wajib diisi').max(300) });
const receiveSchema = z.object({ items: z.array(z.object({ lineId: id, qty: z.number().int().min(0) })).min(1), closeShort: z.boolean().default(false) });
const paySchema = z.object({ amount: z.number().int().positive(), paidAt: z.coerce.date(), note: z.string().max(200).optional(), method: z.enum(['Tunai', 'Transfer Bank']).optional(), bank: z.string().max(80).optional() });

@Controller('purchase')
export class PurchaseController {
  constructor(private readonly po: PurchaseService, private readonly audit: AuditService) {}

  @Get('orders') list(@CurrentUser() u: SessionUser, @Query('branchId') branchId?: string, @Query('status') status?: string) { return this.po.list(u, branchId, status); }
  @Get('orders/:id') detail(@Param('id') pid: string) { return this.po.detail(pid); }

  @RequireAction('purchase.create') @Post('orders')
  async create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(createSchema)) b: z.infer<typeof createSchema>) {
    const r = await this.po.create(u, b);
    await this.audit.log({ action: 'po.create', userId: u.id, branchId: b.branchId, entity: 'PurchaseOrder', entityId: r.id });
    return r;
  }
  @RequireAction('purchase.create') @Patch('orders/:id') edit(@CurrentUser() u: SessionUser, @Param('id') pid: string, @Body(new ZodPipe(createSchema)) b: z.infer<typeof createSchema>) { return this.po.edit(u, pid, b); }
  @RequireAction('purchase.create') @Post('orders/:id/delete') remove(@CurrentUser() u: SessionUser, @Param('id') pid: string) { return this.po.remove(u, pid); }
  @RequireAction('purchase.create') @Post('orders/:id/withdraw') withdraw(@CurrentUser() u: SessionUser, @Param('id') pid: string) { return this.po.withdraw(u, pid); }
  @RequireAction('purchase.create') @Post('orders/:id/submit') submit(@CurrentUser() u: SessionUser, @Param('id') pid: string) { return this.po.submit(u, pid); }

  @RequireAction('purchase.approve') @Post('orders/:id/approve')
  async approve(@CurrentUser() u: SessionUser, @Param('id') pid: string) {
    const r = await this.po.approve(u, pid);
    await this.audit.log({ action: 'po.approve', userId: u.id, entity: 'PurchaseOrder', entityId: pid });
    return r;
  }
  @RequireAction('purchase.approve') @Post('orders/:id/reject')
  reject(@Param('id') pid: string, @Body(new ZodPipe(rejectSchema)) b: z.infer<typeof rejectSchema>) { return this.po.reject(pid, b.reason); }
  @RequireAction('purchase.approve') @Post('orders/:id/cancel') cancel(@CurrentUser() u: SessionUser, @Param('id') pid: string) { return this.po.cancel(u, pid); }

  @RequireAction('purchase.receive') @Post('orders/:id/receive')
  async receive(@CurrentUser() u: SessionUser, @Param('id') pid: string, @Body(new ZodPipe(receiveSchema)) b: z.infer<typeof receiveSchema>) {
    const r = await this.po.receive(u, pid, b.items, b.closeShort);
    await this.audit.log({ action: 'po.receive', userId: u.id, entity: 'PurchaseOrder', entityId: pid, data: { closeShort: b.closeShort } });
    return r;
  }

  @Get('payables') payables(@CurrentUser() u: SessionUser, @Query('branchId') branchId?: string) { return this.po.payables(u, branchId); }
  @RequireAction('finance.pay_debt') @Post('payables/:id/pay')
  pay(@CurrentUser() u: SessionUser, @Param('id') pid: string, @Body(new ZodPipe(paySchema)) b: z.infer<typeof paySchema>) { return this.po.pay(u, pid, b.amount, b.paidAt, b.note, b.method, b.bank); }
  @RequireAction('finance.pay_debt') @Post('payments/:id/void') voidPayment(@CurrentUser() u: SessionUser, @Param('id') pid: string) { return this.po.voidPayment(u, pid); }

  @Get('urm') urm(@CurrentUser() u: SessionUser, @Query('branchId') branchId: string, @Query('from') from: string, @Query('to') to: string) {
    return this.po.urmReport(u, branchId, new Date(from), new Date(to));
  }
}

@Module({ imports: [StockModule], controllers: [PurchaseController], providers: [PurchaseService] })
export class PurchaseModule {}
