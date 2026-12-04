-- WP-07: lebar kertas struk per perangkat kiosk (58/80 mm)
ALTER TABLE "KioskDevice" ADD COLUMN "paperMm" INTEGER NOT NULL DEFAULT 58;
