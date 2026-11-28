"""Lingkungan Alembic. Dipanggil dari app.db.init_db (koneksi diberikan lewat config.attributes)
atau dari CLI `alembic` (koneksi dibuat dari DATABASE_URL di .env)."""

from alembic import context
from sqlmodel import SQLModel

from app import models  # noqa: F401  (registrasi tabel)

target_metadata = SQLModel.metadata


def _run(connection) -> None:
    # render_as_batch: SQLite tidak mendukung sebagian besar ALTER TABLE; batch mode menyalin tabel.
    context.configure(connection=connection, target_metadata=target_metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations() -> None:
    if context.is_offline_mode():
        raise SystemExit("Mode offline (--sql) tidak didukung.")
    connection = context.config.attributes.get("connection")
    if connection is not None:
        _run(connection)
        return
    from app.db import make_engine

    engine = make_engine()
    try:
        with engine.begin() as conn:
            _run(conn)
    finally:
        engine.dispose()  # Windows: lepaskan file SQLite


run_migrations()
