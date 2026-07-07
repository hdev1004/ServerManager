import logging
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from app.config import DATABASE_URL

logger = logging.getLogger(__name__)

engine = create_async_engine(DATABASE_URL, echo=False)
async_session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def run_migrations() -> None:
    """Run Alembic migrations programmatically (async-safe).

    Uses a thread-pool executor so that the blocking Alembic/SQLite calls
    don't block the event loop.
    """
    import asyncio
    import functools

    def _run_alembic() -> None:
        from alembic.config import Config
        from alembic import command

        alembic_cfg = Config("alembic.ini")
        command.upgrade(alembic_cfg, "head")

    loop = asyncio.get_event_loop()
    await loop.run_in_executor(None, functools.partial(_run_alembic))


async def init_db() -> None:
    """Initialise the database.

    Strategy:
    1. Try Alembic ``upgrade head`` so that any pending schema changes are
       applied on existing databases.
    2. Fall back to ``create_all`` for brand-new installs where Alembic has
       not yet been stamped (e.g. the DB file does not exist yet and Alembic
       cannot connect in time) — or when Alembic is simply not installed.

    Both paths are idempotent: tables/rows that already exist are left alone.
    """
    try:
        await run_migrations()
        logger.info("Database migrations applied via Alembic.")
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "Alembic migration failed (%s). Falling back to create_all.", exc
        )
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        logger.info("Database tables ensured via SQLAlchemy create_all.")


async def get_db():
    async with async_session() as session:
        yield session
