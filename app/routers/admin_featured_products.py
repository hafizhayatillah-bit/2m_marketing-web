from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session

from app.auth import verify_admin
from app.cloudinary_utils import upload_image
from app.database import get_db
from app.models import FeaturedProduct
from app.routers.featured_products import invalidate_featured_products_cache
from app.services.pos_catalog import catalog

router = APIRouter(
    prefix="/admin/featured-products",
    tags=["Admin Featured Products"],
    dependencies=[Depends(verify_admin)],
)
templates = Jinja2Templates(directory="app/templates")


def _get_featured_product_or_404(featured_product_id: int, db: Session) -> FeaturedProduct:
    featured_product = db.get(FeaturedProduct, featured_product_id)
    if featured_product is None:
        raise HTTPException(status_code=404, detail="Produk unggulan tidak ditemukan")
    return featured_product


def _pos_products_by_category() -> list[tuple[str, list[dict]]]:
    """Produk POS untuk pilihan di form, dikelompokkan per kategori (urutan dari POS)."""
    groups: dict[str, list[dict]] = {}
    for product in catalog.products():
        groups.setdefault(product["category"], []).append(product)
    return list(groups.items())


def _require_pos_product(product_code: str) -> str:
    code = product_code.strip()
    if code not in catalog.by_code():
        raise HTTPException(
            status_code=400,
            detail="Kode produk tidak ada di 2m-sembako-pos (atau POS sedang tidak bisa dihubungi). Pilih dari daftar.",
        )
    return code


def _form(request: Request, featured_product: Optional[FeaturedProduct]):
    return templates.TemplateResponse(
        request=request,
        name="admin/featured_product/form.html",
        context={"featured_product": featured_product, "product_groups": _pos_products_by_category()},
    )


@router.get("/", response_class=HTMLResponse)
def list_featured_products(request: Request, db: Session = Depends(get_db)):
    featured_products = db.query(FeaturedProduct).order_by(FeaturedProduct.position).all()
    pos_products = catalog.by_code()
    return templates.TemplateResponse(
        request=request,
        name="admin/featured_product/list.html",
        context={"featured_products": featured_products, "pos_products": pos_products},
    )


@router.get("/create", response_class=HTMLResponse)
def create_featured_product_form(request: Request):
    return _form(request, None)


@router.post("/create")
def create_featured_product(
    product_code: str = Form(...),
    image_url: Optional[str] = Form(None),
    image_file: Optional[UploadFile] = File(None),
    position: int = Form(...),
    db: Session = Depends(get_db),
):
    code = _require_pos_product(product_code)
    if image_file and image_file.filename:
        image_url = upload_image(image_file, folder="featured_products")
    new_featured_product = FeaturedProduct(product_code=code, image_url=image_url or None, position=position)
    db.add(new_featured_product)
    db.commit()
    invalidate_featured_products_cache()
    return RedirectResponse(url="/admin/featured-products/", status_code=303)


@router.get("/{featured_product_id}/edit", response_class=HTMLResponse)
def edit_featured_product_form(featured_product_id: int, request: Request, db: Session = Depends(get_db)):
    return _form(request, _get_featured_product_or_404(featured_product_id, db))


@router.post("/{featured_product_id}/edit")
def edit_featured_product(
    featured_product_id: int,
    product_code: str = Form(...),
    image_url: Optional[str] = Form(None),
    image_file: Optional[UploadFile] = File(None),
    position: int = Form(...),
    db: Session = Depends(get_db),
):
    featured_product = _get_featured_product_or_404(featured_product_id, db)
    code = product_code.strip()
    if code != featured_product.product_code:
        code = _require_pos_product(code)  # kode lama boleh disimpan ulang walau POS sedang tidak bisa dihubungi
    if image_file and image_file.filename:
        image_url = upload_image(image_file, folder="featured_products")
    featured_product.product_code = code
    featured_product.image_url = image_url or None
    featured_product.position = position
    db.commit()
    invalidate_featured_products_cache()
    return RedirectResponse(url="/admin/featured-products/", status_code=303)


@router.post("/{featured_product_id}/delete")
def delete_featured_product(featured_product_id: int, db: Session = Depends(get_db)):
    featured_product = _get_featured_product_or_404(featured_product_id, db)
    db.delete(featured_product)
    db.commit()
    invalidate_featured_products_cache()
    return RedirectResponse(url="/admin/featured-products/", status_code=303)


@router.post("/{featured_product_id}/toggle-active")
def toggle_featured_product_active(featured_product_id: int, db: Session = Depends(get_db)):
    featured_product = _get_featured_product_or_404(featured_product_id, db)
    featured_product.is_active = not featured_product.is_active
    db.commit()
    invalidate_featured_products_cache()
    return RedirectResponse(url="/admin/featured-products/", status_code=303)
