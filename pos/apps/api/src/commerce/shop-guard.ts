import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';
import { CommerceService } from './commerce.service';

/**
 * Menutup seluruh `/api/shop/*` (toko online bawaan POS) dengan 404 selama setelan `shop_enabled` mati (WP-10).
 * Hanya dipasang di `ShopController`: kiosk (`/kiosk/*`) dan webhook pembayaran (`/payments/*`) tidak ikut tertutup.
 */
@Injectable()
export class ShopOpenGuard implements CanActivate {
  constructor(private readonly commerce: CommerceService) {}
  async canActivate(): Promise<boolean> {
    if (!(await this.commerce.shopOpen())) throw new NotFoundException('Toko online belum tersedia');
    return true;
  }
}
