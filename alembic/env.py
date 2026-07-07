import asyncio
from logging.config import fileConfig

from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

from alembic import context

# ---------------------------------------------------------------------------
# Project imports
# ---------------------------------------------------------------------------
# Import Base so Alembic can compare the current schema against the models.
# Importing app.models is enough because it registers all mapped classes on
# Base.metadata as a side-effect.
from app.database import Base  # noqa: F401
import app.models  # noqa: F401  – ensures all tables are registered on Base

from app.config import DATABASE_URL

# ---------------------------------------------------------------------------
# Alembic Config object
# ---------------------------------------------------------------------------
config = context.config

# Interpret the config file for Python logging.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Supply the target metadata so autogenerate can diff against the models.
target_metadata = Base.metadata

# ---------------------------------------------------------------------------
# Build a *synchronous* URL for the offline runner and a *async* URL for the
# online runner.  aiosqlite -> pysqlite (sync) for offline; keep aiosqlite
# for online (async engine).
# ---------------------------------------------------------------------------

def _make_sync_url(url: str) -> str:
    """Replace the async driver so the offline runner can use it."""
    return url.replace("sqlite+aiosqlite", "sqlite", 1)


# ---------------------------------------------------------------------------
# Offline migrations  (alembic upgrade head --sql)
# ---------------------------------------------------------------------------

def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL and not an Engine, though
    an Engine is acceptable here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the script output.
    """
    url = _make_sync_url(DATABASE_URL)
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


# ---------------------------------------------------------------------------
# Online migrations  (alembic upgrade head)
# ---------------------------------------------------------------------------

def do_run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Create an async engine and run migrations through a sync connection."""
    configuration = config.get_section(config.config_ini_section, {})
    # Override whatever is in alembic.ini with our async URL
    configuration["sqlalchemy.url"] = DATABASE_URL

    connectable = async_engine_from_config(
        configuration,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    asyncio.run(run_async_migrations())


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
