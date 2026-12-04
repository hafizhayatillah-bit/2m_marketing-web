import { Controller, Get, Header, Injectable, Module } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators';
import { productImages } from '../master/product-images';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Daftar produk umum untuk website marketing (WP-11). Bukan bagian toko online, jadi tidak ikut `shop_enabled`.
 * Hanya kolom yang aman dipublikasikan: tanpa harga, modal, stok, barcode, atau data cabang.
 */
export type PublicProduct = { code: string; name: string; description: string | null; image_url: string | null; category: string };

/** Kolom yang diambil dari database. Sengaja `select` eksplisit: harga/modal/stok tidak pernah ikut terbaca. */
export const PUBLIC_PRODUCT_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  subCategory: { select: { name: true, category: { select: { name: true } } } },
} as const;

type Row = { id: string; code: string; name: string; description: string | null; subCategory?: { name?: string | null; category?: { name?: string | null } | null } | null };

/** Petakan satu baris ke bentuk publik. Kategori = kategori induk (mis. "Sembako"), cadangannya sub kategori. */
export function toPublicProduct(p: Row, img: string | null): PublicProduct {
  const category = p.subCategory?.category?.name?.trim() || p.subCategory?.name?.trim() || 'Lainnya';
  return { code: p.code, name: p.name, description: p.description?.trim() || null, image_url: img, category };
}

@Injectable()
export class PublicProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Produk aktif, urut kategori lalu nama. `image_url` relatif ke API POS (`/api/img/product/<id>?v=...`). */
  async list(): Promise<PublicProduct[]> {
    const rows = (await this.prisma.product.findMany({ where: { isActive: true }, select: PUBLIC_PRODUCT_SELECT, orderBy: { name: 'asc' } })) as Row[];
    const imgs = await productImages(this.prisma, rows.map((r) => r.id));
    return rows
      .map((r) => toPublicProduct(r, imgs.get(r.id) ?? null))
      .sort((a, b) => a.category.localeCompare(b.category, 'id') || a.name.localeCompare(b.name, 'id'));
  }
}

/** `GET /api/public/products`: publik, dibatasi laju, boleh di-cache 5 menit. Dipanggil FastAPI lewat 127.0.0.1:4000. */
@Public()
@Controller('public')
export class PublicProductsController {
  constructor(private readonly s: PublicProductsService) {}
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'public, max-age=300')
  @Get('products')
  products() { return this.s.list(); }
}

@Module({ controllers: [PublicProductsController], providers: [PublicProductsService] })
export class PublicProductsModule {}
