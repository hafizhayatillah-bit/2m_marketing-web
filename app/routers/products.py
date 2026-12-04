from typing import List, Optional

from fastapi import APIRouter

from app.schemas.product import ProductOut
from app.services.pos_catalog import catalog

router = APIRouter(prefix="/products", tags=["products"])


@router.get("", response_model=List[ProductOut])
def list_products(category: Optional[str] = None):
    """Produk aktif dari 2m-sembako-pos (cache 5 menit). POS mati: cache terakhir atau daftar kosong, tidak pernah 500."""
    products = catalog.products()
    if category is not None:
        products = [p for p in products if p["category"] == category]
    return products
