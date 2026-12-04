from typing import Optional

from pydantic import BaseModel


class ProductOut(BaseModel):
    """Produk untuk website, dari katalog 2m-sembako-pos (WP-11). `id` = `code` = kode barang POS."""

    id: str
    code: str
    name: str
    description: Optional[str] = None
    image_url: Optional[str] = None
    category: str
