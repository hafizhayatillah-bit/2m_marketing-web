"""featured_products: product_id (FK ke products) -> product_code (kode barang 2m-sembako-pos)

WP-11: produk website dibaca dari POS. Data produk unggulan lama hanya demo, jadi dihapus
(keputusan #8 plan.md); setelah migrasi produk unggulan dipilih ulang di admin website.

Revision ID: b2d4f6a8c013
Revises: a7c9e1f3b582
Create Date: 2026-12-04 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b2d4f6a8c013'
down_revision: Union[str, Sequence[str], None] = 'a7c9e1f3b582'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute("DELETE FROM featured_products")
    op.drop_column('featured_products', 'product_id')  # FK ke products ikut terhapus
    op.add_column('featured_products', sa.Column('product_code', sa.String(length=64), nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("DELETE FROM featured_products")
    op.drop_column('featured_products', 'product_code')
    op.add_column('featured_products', sa.Column('product_id', sa.Integer(), nullable=False))
    op.create_foreign_key(
        'featured_products_product_id_fkey', 'featured_products', 'products', ['product_id'], ['id'], ondelete='CASCADE'
    )
