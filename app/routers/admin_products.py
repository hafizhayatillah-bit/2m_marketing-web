"""Admin produk website: dimatikan di WP-11.

Website membaca produk dari 2m-sembako-pos, jadi tambah/ubah/hapus produk di admin website tidak dipakai lagi.
Halaman ini hanya menampilkan petunjuk. Tabel `products` masih dipakai kiosk lama (`/admin-pos`) sampai WP-13;
router ini dan tabelnya dihapus di WP-14.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates

from app.auth import verify_admin

router = APIRouter(prefix="/admin/products", tags=["Admin Products"], dependencies=[Depends(verify_admin)])
templates = Jinja2Templates(directory="app/templates")

PRODUCTS_MANAGED_IN_POS = "Produk dikelola di 2m-sembako-pos (Data Master › Master Barang)."


@router.get("/", response_class=HTMLResponse)
def list_products(request: Request):
    return templates.TemplateResponse(request=request, name="admin/product/list.html", context={})


@router.get("/create", include_in_schema=False)
@router.get("/{product_id}/edit", include_in_schema=False)
def product_form_disabled(product_id: Optional[int] = None):
    return RedirectResponse(url="/admin/products/", status_code=303)


@router.post("/create", include_in_schema=False)
@router.post("/{product_id}/edit", include_in_schema=False)
@router.post("/{product_id}/delete", include_in_schema=False)
@router.post("/{product_id}/toggle-active", include_in_schema=False)
def product_change_disabled(product_id: Optional[int] = None):
    raise HTTPException(status_code=410, detail=PRODUCTS_MANAGED_IN_POS)
