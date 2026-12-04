import type { PrismaService } from '../prisma/prisma.service';

/** URL foto produk (null bila belum ada foto). Versi = waktu ubah terakhir supaya cache ikut berganti. */
export async function productImages(prisma: PrismaService, ids: string[]): Promise<Map<string, string>> {
  const rows = await prisma.product.findMany({ where: { id: { in: ids }, imageUrl: { not: null } }, select: { id: true, updatedAt: true } });
  return new Map(rows.map((r) => [r.id, `/api/img/product/${r.id}?v=${r.updatedAt.getTime()}`]));
}

