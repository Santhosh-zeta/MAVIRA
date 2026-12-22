from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool, text

from app.core.config import get_settings
from app.db.session import Base
import app.models  # noqa: F401  (register tables)

settings = get_settings()
config = context.config
config.set_main_option("sqlalchemy.url", settings.database_url)
if config.config_file_name is not None:
    fileConfig(config.config_file_name, disable_existing_loggers=False)
target_metadata = Base.metadata

# DB_SCHEMA keeps MAVIRA's tables (and Alembic's version table) in their own
# Postgres schema, so the database can be shared with other apps.
SCHEMA = settings.db_schema if not settings.database_url.startswith("sqlite") else None


def _enter_schema() -> None:
    """Create the schema and point this migration transaction at it."""
    if SCHEMA:
        context.execute(f'CREATE SCHEMA IF NOT EXISTS "{SCHEMA}"')
        context.execute(f'SET LOCAL search_path TO "{SCHEMA}"')


def _include_object(obj, name, type_, reflected, compare_to):
    # The version table lives beside the app tables when DB_SCHEMA is set.
    return not (type_ == "table" and name == "alembic_version")


def run_migrations_offline() -> None:
    context.configure(url=config.get_main_option("sqlalchemy.url"), target_metadata=target_metadata,
                      literal_binds=True, dialect_opts={"paramstyle": "named"},
                      version_table_schema=SCHEMA)
    with context.begin_transaction():
        _enter_schema()
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(config.get_section(config.config_ini_section, {}), prefix="sqlalchemy.",
                                     poolclass=pool.NullPool)
    with connectable.connect() as connection:
        if SCHEMA:
            # Session-level here (a direct, short-lived migration connection) so
            # that reflection for `alembic check` also looks in the schema.
            connection.execute(text(f'CREATE SCHEMA IF NOT EXISTS "{SCHEMA}"'))
            connection.execute(text(f'SET search_path TO "{SCHEMA}"'))
            connection.commit()
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True,
                          version_table_schema=SCHEMA, include_object=_include_object)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
