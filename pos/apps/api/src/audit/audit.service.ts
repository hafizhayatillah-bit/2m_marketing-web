import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  action: string;
  userId?: string | null;
  entity?: string;
  entityId?: string;
  branchId?: string;
  data?: Record<string, unknown>;
  ip?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');
  constructor(private readonly prisma: PrismaService) {}

  /** Mencatat jejak; kegagalan audit tidak boleh menggagalkan aksi utama, tapi dicatat di log. */
  async log(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          action: entry.action,
          userId: entry.userId ?? null,
          entity: entry.entity,
          entityId: entry.entityId,
          branchId: entry.branchId,
          data: (entry.data ?? undefined) as Prisma.InputJsonValue | undefined,
          ip: entry.ip,
        },
      });
    } catch (e) {
      this.logger.error(`Gagal menulis audit ${entry.action}: ${(e as Error).message}`);
    }
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
