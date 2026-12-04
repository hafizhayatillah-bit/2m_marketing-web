from typing import List, Optional

from pydantic import BaseModel


class FeaturedProductPublicOut(BaseModel):
    id: int
    product_code: str
    name: str
    image_url: Optional[str] = None
    position: int


class FeaturedProductListOut(BaseModel):
    items: List[FeaturedProductPublicOut]
    total: int
