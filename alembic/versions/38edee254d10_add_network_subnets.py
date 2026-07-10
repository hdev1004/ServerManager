"""add_network_subnets

Revision ID: 38edee254d10
Revises: 198b1e5a419b
Create Date: 2026-07-08

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '38edee254d10'
down_revision: Union[str, None] = '198b1e5a419b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('network_subnets',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('cidr', sa.String(), nullable=False),
        sa.Column('color', sa.String(), nullable=True),
        sa.Column('scan_interval', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=True),
        sa.PrimaryKeyConstraint('id')
    )


def downgrade() -> None:
    op.drop_table('network_subnets')
