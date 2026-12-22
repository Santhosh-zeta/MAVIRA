from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


_settings = get_settings()
_url = _settings.database_url
_kwargs: dict = {"pool_pre_ping": True, "future": True}
if _url.startswith("sqlite"):
    _kwargs["connect_args"] = {"check_same_thread": False}
else:
    connect_args: dict = {"connect_timeout": 10}
    # Supabase's transaction pooler (port 6543 / pooler.supabase.com) does not
    # support server-side prepared statements.
    if ":6543" in _url or "pooler.supabase.com" in _url:
        connect_args["prepare_threshold"] = None
    _kwargs["connect_args"] = connect_args
    if _settings.db_pool.lower() == "null":
        _kwargs["poolclass"] = NullPool
engine = create_engine(_url, **_kwargs)
# Keep every table in its own schema when DB_SCHEMA is set, so MAVIRA can share
# a database with other apps. The translation is applied per statement, so it
# also works through Supabase's transaction pooler (no session state needed).
DB_SCHEMA = _settings.db_schema if not _url.startswith("sqlite") else None
if DB_SCHEMA:
    engine = engine.execution_options(schema_translate_map={None: DB_SCHEMA})
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def session_scope() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
