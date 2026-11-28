"""Migrasi Alembic: skema hasil migrasi = model, dan database lama (create_all) tetap utuh."""

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlmodel import Session, SQLModel, select

from app.db import alembic_config, init_db, make_engine, migration_transaction
from app.models import Case, CasePriority


def _head() -> str:
    return ScriptDirectory.from_config(alembic_config()).get_current_head()


def _version(engine) -> str:
    with engine.connect() as conn:
        return conn.execute(text("select version_num from alembic_version")).scalar_one()


def test_migrations_match_models(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'm.db'}")
    init_db(engine)
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), SQLModel.metadata)
    engine.dispose()
    assert diff == [], f"Model berubah tanpa migrasi; buat dengan `alembic revision --autogenerate`: {diff}"


def test_init_db_is_idempotent(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'm.db'}")
    init_db(engine)
    init_db(engine)
    assert _version(engine) == _head()
    engine.dispose()


def _db_at_0001_with_case(tmp_path, name, keep_version: bool):
    """Database berskema 0001 (= hasil create_all sebelum Alembic) berisi satu kasus."""
    from alembic import command

    engine = make_engine(f"sqlite:///{tmp_path / name}")
    cfg = alembic_config()
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0001")
        if not keep_version:
            conn.execute(text("drop table alembic_version"))
        conn.execute(text("insert into cases (title, stage, status, created_at) "
                          "values ('Kasus lama', 'DATA', 'OPEN', '2026-11-01 00:00:00')"))
    return engine


def test_legacy_create_all_db_is_stamped_and_kept(tmp_path):
    engine = _db_at_0001_with_case(tmp_path, "legacy.db", keep_version=False)
    init_db(engine)
    assert _version(engine) == _head()
    with Session(engine) as s:
        assert [c.title for c in s.exec(select(Case)).all()] == ["Kasus lama"]
    engine.dispose()


def test_0002_metadata_defaults_for_existing_rows(tmp_path):
    engine = _db_at_0001_with_case(tmp_path, "v1.db", keep_version=True)
    init_db(engine)
    with Session(engine) as s:
        c = s.exec(select(Case)).one()
        assert c.priority == CasePriority.MEDIUM and c.reporter_name is None and c.department is None
    engine.dispose()


def test_failed_ddl_is_rolled_back(tmp_path):
    """Migrasi yang gagal di tengah tidak boleh meninggalkan kolom setengah jadi (DDL ikut transaksi)."""
    import pytest

    engine = make_engine(f"sqlite:///{tmp_path / 'tx.db'}")
    init_db(engine)
    with pytest.raises(RuntimeError), migration_transaction(engine) as conn:
        conn.exec_driver_sql("alter table cases add column tmp_kolom varchar")
        raise RuntimeError("migrasi gagal")
    with engine.connect() as conn:
        cols = [r[1] for r in conn.exec_driver_sql("pragma table_info(cases)")]
    engine.dispose()
    assert "tmp_kolom" not in cols


def test_0003_closed_cases_get_solved_resolution(tmp_path):
    from alembic import command

    from app.models import CaseResolution

    engine = make_engine(f"sqlite:///{tmp_path / 'v2.db'}")
    cfg = alembic_config()
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0002")
        conn.execute(text("insert into cases (title, stage, status, created_at, priority) values "
                          "('Lama selesai', 'SELESAI', 'CLOSED', '2026-11-01 00:00:00', 'MEDIUM'), "
                          "('Lama jalan', 'DATA', 'OPEN', '2026-11-01 00:00:00', 'MEDIUM')"))
    init_db(engine)
    with Session(engine) as s:
        got = {c.title: c.resolution for c in s.exec(select(Case)).all()}
    engine.dispose()
    assert got == {"Lama selesai": CaseResolution.SOLVED, "Lama jalan": None}
