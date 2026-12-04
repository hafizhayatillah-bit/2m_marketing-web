import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from './audit/audit.service';
import { AuthModule } from './auth/auth.module';
import { AccessGuard, SessionGuard } from './auth/guards';
import { BranchesModule } from './branches/branches.module';
import { MasterModule } from './master/master.module';
import { StockModule } from './stock/stock.module';
import { PurchaseModule } from './purchase/purchase.module';
import { SalesModule } from './sales/sales.module';
import { FinanceModule } from './finance/finance.module';
import { ReportsModule } from './reports/reports.module';
import { IoModule } from './io/io.module';
import { FlowModule } from './stock/flow.module';
import { CommerceModule } from './commerce/commerce.module';
import { HealthModule } from './health/health.module';
import { PublicProductsModule } from './public/public-products.module';
import { PrismaModule } from './prisma/prisma.service';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    // Batas umum 300 request/menit per IP; login punya batas sendiri yang lebih ketat.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    PrismaModule,
    AuditModule,
    AuthModule,
    BranchesModule,
    UsersModule,
    MasterModule,
    StockModule,
    PurchaseModule,
    SalesModule,
    FinanceModule,
    ReportsModule,
    IoModule,
    FlowModule,
    CommerceModule,
    HealthModule,
    PublicProductsModule,
  ],
  providers: [
    // Urutan penting: batas request -> sesi -> peran & izin aksi.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AppModule {}
