from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.cache import get_or_set, invalidate
from app.database import get_db
from app.models import FeaturedProduct
from app.schemas.featured_product import FeaturedProductListOut, FeaturedProductPublicOut
from app.services.pos_catalog import catalog

router = APIRouter(prefix="/featured-products", tags=["featured-products"])

CACHE_PREFIX = "featured-products"
CACHE_TTL_SECONDS = 5 * 60  # homepage is hit often; dataset is tiny but cache is what's expensive to skip


def invalidate_featured_products_cache() -> None:
    invalidate(CACHE_PREFIX)


def _active_rows(db: Session) -> list[dict]:
    """Baris produk unggulan aktif (urut posisi), disimpan di cache 5 menit."""

    def load() -> list[dict]:
        rows = db.execute(
            select(FeaturedProduct.id, FeaturedProduct.product_code, FeaturedProduct.image_url, FeaturedProduct.position)
            .where(FeaturedProduct.is_active == True)
            .order_by(FeaturedProduct.position, FeaturedProduct.id)
        ).all()
        return [dict(row._mapping) for row in rows]

    return get_or_set(f"{CACHE_PREFIX}:rows", CACHE_TTL_SECONDS, load)


def join_with_catalog(rows: list[dict], products_by_code: dict[str, dict]) -> list[FeaturedProductPublicOut]:
    """Gabungkan dengan katalog POS lewat kode barang. Kode yang tidak ada/nonaktif di POS dilewati."""
    items = []
    for row in rows:
        product = products_by_code.get(row["product_code"])
        if product is None:
            continue
        items.append(
            FeaturedProductPublicOut(
                id=row["id"],
                product_code=row["product_code"],
                name=product["name"],
                image_url=row["image_url"] or product["image_url"],
                position=row["position"],
            )
        )
    return items


@router.get("", response_model=FeaturedProductListOut)
def list_featured_products(limit: int = 4, offset: int = 0, db: Session = Depends(get_db)):
    items = join_with_catalog(_active_rows(db), catalog.by_code())
    offset = max(offset, 0)
    limit = max(limit, 0)
    return FeaturedProductListOut(items=items[offset : offset + limit], total=len(items))
