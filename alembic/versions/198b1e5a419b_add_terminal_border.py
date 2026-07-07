"""add_terminal_border

Revision ID: 198b1e5a419b
Revises: 218bc84b0f89
Create Date: 2026-07-07

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '198b1e5a419b'
down_revision: Union[str, None] = '218bc84b0f89'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('terminal_border', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'terminal_border')
