"""add_script_user_id

Revision ID: 3424db518882
Revises: 9dcd7f3818e2
Create Date: 2026-07-07 16:14:10.834674

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '3424db518882'
down_revision: Union[str, None] = '9dcd7f3818e2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('saved_scripts', sa.Column('user_id', sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column('saved_scripts', 'user_id')
