"""add_terminal_font

Revision ID: 218bc84b0f89
Revises: 3424db518882
Create Date: 2026-07-07 17:26:08.482579

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '218bc84b0f89'
down_revision: Union[str, None] = '3424db518882'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('terminal_font', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'terminal_font')
