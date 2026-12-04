import logging
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.routers import (
    admin_promo,
    admin_products,
    admin_news,
    admin_branches,
    admin_featured_products,
    branches,
    news,
    products,
    promos,
    featured_products,
)
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from app.database import engine, Base, get_db
from app.routers import pages

# Kasir lama (kiosk-web di /kiosk, admin-pos-web di /admin-pos, API /api/v1/kiosk/* dan /api/v1/admin/*)
# dinonaktifkan di WP-14: kasir sekarang 2m-sembako-pos (folder pos/). Filenya sengaja TIDAK dihapus
# (app/routers/kiosk.py, admin_pos.py, services/kiosk_orders.py, services/stock.py, app/payments/, model,
# tabel, env KIOSK_*) sebagai referensi; menyalakan lagi = kembalikan import, include_router, dan
# rute penyajian dist dari riwayat git (commit WP-14).

# Kita gunakan Alembic untuk manajemen tabel, jadi tidak perlu Base.metadata.create_all(bind=engine)
app = FastAPI(title="2M Sembako API")

PROJECT_ROOT = Path(__file__).resolve().parent.parent

# Daftarkan router
app.include_router(admin_promo.router)
app.include_router(admin_products.router)
app.include_router(admin_news.router)
app.include_router(admin_branches.router)
app.include_router(admin_featured_products.router)
app.include_router(branches.router, prefix="/api/v1/public")
app.include_router(promos.router, prefix="/api/v1/public")
app.include_router(products.router, prefix="/api/v1/public")
app.include_router(news.router, prefix="/api/v1/public")
app.include_router(featured_products.router, prefix="/api/v1/public")
app.include_router(pages.router)

# Frontend publik (HTML + Tailwind build + partials) disajikan sebagai static files.
app.mount("/assets", StaticFiles(directory=PROJECT_ROOT / "assets"), name="assets")
app.mount("/partials", StaticFiles(directory=PROJECT_ROOT / "partials"), name="partials")


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    # Browsers dan Google meminta path ini secara default; pakai logo 2M Sembako (persegi).
    return FileResponse(PROJECT_ROOT / "assets" / "images" / "icons" / "favicon.ico", media_type="image/x-icon")

@app.get("/health")
def health():
    """Cek proses app hidup, tanpa menyentuh database."""
    return {"status": "ok"}

@app.get("/health/db")
def health_db(db: Session = Depends(get_db)):
    """Cek app + koneksi database benar-benar berhasil."""
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        # Pesan asli (host pooler, user DB, dsb.) hanya ke log server, bukan ke publik.
        logging.getLogger("health").exception("health/db gagal")
        raise HTTPException(status_code=503, detail="database unreachable")
    return {"status": "ok", "db": "connected"}

# app.mount("/static", StaticFiles(directory="app/static"), name="static")
