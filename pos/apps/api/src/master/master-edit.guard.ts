import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user';
import { PrismaService } from '../prisma/prisma.service';

/** Data Master yang boleh dikelola Kepala Cabang bila diberi izin "Kelola" di Akses Menu. */
const SEG: Record<string, string> = { categories: '/master/kategori', 'sub-categories': '/master/subkategori', units: '/master/satuan', suppliers: '/master/supplier', products: '/master/barang' };
const KIND: Record<string, string> = { BANK: '/master/bank', KATEGORI_KONSUMEN: '/master/kategori-konsumen', METODE_BAYAR: '/master/metode-pembayaran', OPSI_PENGIRIMAN: '/master/opsi-pengiriman', KATEGORI_PENGELUARAN: '/master/kategori-pengeluaran' };

interface Access { edit?: { roles?: { KEPALA_CABANG?: string[] }; users?: Record<string, string[]> } }

@Injectable()
export class MasterEditGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<{ user?: SessionUser; path: string; body?: { kind?: string } }>();
    const u = req.user;
    if (!u) return false;
    if (u.role === 'SUPERADMIN') return true;
    const deny = () => { throw new ForbiddenException('Kamu hanya bisa melihat data ini. Minta Superadmin memberi izin Kelola di Akses Menu.'); };
    if (u.role !== 'KEPALA_CABANG') deny();
    const href = await this.hrefOf(req.path, req.body);
    if (!href) deny();
    const row = await this.prisma.setting.findUnique({ where: { key: 'menu_access' } });
    const e = ((row?.value ?? {}) as Access).edit ?? {};
    const list = e.users?.[u.id] ?? e.roles?.KEPALA_CABANG ?? [];
    if (!list.includes(href!)) deny();
    return true;
  }

  /** /api/master/<seg>/... → halaman Data Master yang bersangkutan. */
  private async hrefOf(path: string, body?: { kind?: string }): Promise<string | null> {
    const parts = path.split('/').filter(Boolean); // api, master, seg, id?, ...
    const i = parts.indexOf('master');
    const seg = parts[i + 1] ?? '', id = parts[i + 2];
    if (SEG[seg]) return SEG[seg];
    if (seg === 'items') {
      if (body?.kind && !id) return KIND[body.kind] ?? null;
      if (id) { const it = await this.prisma.masterItem.findUnique({ where: { id }, select: { kind: true } }); return it ? KIND[it.kind] ?? null : null; }
    }
    return null;
  }
}
