from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from sqlalchemy import event, inspect
from sqlalchemy.engine import Connection, Engine
from sqlmodel import Session, create_engine

from app import models  # noqa: F401  (registrasi tabel)
from app.settings import ROOT, get_settings


def make_engine(url: str | None = None, **kw) -> Engine:
    url = url or get_settings().database_url
    if url.startswith("sqlite:///") and ":memory:" not in url:
        path = Path(url.removeprefix("sqlite:///"))
        if not path.is_absolute():  # relatif terhadap folder proyek, bukan cwd
            path = ROOT / path
            url = f"sqlite:///{path}"
        path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(url, connect_args={"check_same_thread": False}, **kw)

    @event.listens_for(engine, "connect")
    def _pragmas(dbapi_conn, _):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        if ":memory:" not in url:
            cur.execute("PRAGMA journal_mode=WAL")
        cur.close()

    return engine


_engine: Engine | None = None


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        _engine = make_engine()
    return _engine


MIGRATIONS_DIR = ROOT / "app" / "migrations"
BASELINE_REVISION = "0001"  # skema yang dulu dibuat create_all


def alembic_config():
    from alembic.config import Config

    cfg = Config()
    cfg.set_main_option("script_location", str(MIGRATIONS_DIR))
    return cfg


def init_db(engine: Engine | None = None) -> None:
    """Bawa skema database ke versi terbaru (alembic upgrade head). Aman dijalankan berulang.

    Database lama yang dibuat dengan create_all (sebelum ada Alembic) ditandai sebagai baseline dulu,
    sehingga datanya tetap utuh dan hanya migrasi sesudahnya yang dijalankan.
    """
    from alembic import command

    cfg = alembic_config()
    with migration_transaction(engine or get_engine()) as conn:
        cfg.attributes["connection"] = conn
        tables = set(inspect(conn).get_table_names())
        if "cases" in tables and "alembic_version" not in tables:
            command.stamp(cfg, BASELINE_REVISION)
        command.upgrade(cfg, "head")


@contextmanager
def migration_transaction(engine: Engine) -> Iterator[Connection]:
    """Koneksi untuk migrasi dengan DDL di dalam transaksi: gagal di tengah → rollback total.

    Driver sqlite3 Python secara bawaan menjalankan ALTER/CREATE di luar transaksi, sehingga migrasi yang gagal
    meninggalkan skema setengah jadi. Di sini transaksi implisit driver dimatikan dan BEGIN dikirim sendiri.
    Hanya untuk migrasi: request biasa tetap memakai perilaku bawaan, agar request yang lama (mis. menunggu AI)
    tidak menahan snapshot baca yang membuat penulisan berikutnya gagal.
    """
    with engine.connect() as conn:
        raw = conn.connection.driver_connection
        prev = raw.isolation_level
        raw.isolation_level = None
        try:
            conn.exec_driver_sql("BEGIN")
            yield conn
            conn.commit()
        except BaseException:
            conn.rollback()
            raise
        finally:
            raw.isolation_level = prev


def get_session() -> Iterator[Session]:
    with Session(get_engine()) as s:
        yield s
