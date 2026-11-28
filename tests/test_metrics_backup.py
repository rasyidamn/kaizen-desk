"""Metrik, backup zip, ekspor JSON kasus."""

import json
import sqlite3
import zipfile
from datetime import timedelta

import pytest
from sqlmodel import Session, select

from app.ai.providers.fake import FakeProvider
from app.ai import orchestrator
from app.backup import export_case, make_backup
from app.db import init_db, make_engine
from app.domain import board
from app.kb import workflow
from app.metrics import case_metrics, fmt_duration, summary
from app.models import Actor, AICallLog, Case, StageTransition, TimelineEvent
from tests.conftest import build_doc_case


def test_fmt_duration():
    assert fmt_duration(None) == "–" and fmt_duration(20) == "< 1 m"
    assert fmt_duration(125 * 60) == "2 j 5 m" and fmt_duration(26 * 3600) == "1 h 2 j"


def _shift_times(session, case, hours_per_step=1.0):
    """Buat waktu transisi berurutan 1 jam per langkah supaya durasi bisa diperiksa."""
    t0 = case.created_at
    for i, t in enumerate(session.exec(select(StageTransition).where(StageTransition.case_id == case.id)
                                       .order_by(StageTransition.id)).all(), start=1):
        t.at = t0 + timedelta(hours=hours_per_step * i)
        session.add(t)
    session.commit()


def test_case_metrics_after_full_flow(session, case, cfg, settings):
    build_doc_case(session, case, cfg)
    doc = workflow.generate_draft(session, case, FakeProvider(), Actor.IT, cfg, settings).doc
    workflow.submit_for_review(session, doc, Actor.IT)
    workflow.approve(session, doc, "Budi", Actor.IT, cfg, settings)
    _shift_times(session, case)
    case.closed_at = case.created_at + timedelta(hours=8)
    session.add(case); session.commit()

    m = case_metrics(session, case)
    # DATA→HIP→UJI→SOL→VER→(mundur)SOL→VER→DOK→SELESAI = 8 transisi, 1 jam per transisi
    assert m.status == "closed" and m.duration_s == 8 * 3600
    assert m.stage_seconds["SOLUSI"] == 2 * 3600 and m.stage_seconds["VERIFIKASI"] == 2 * 3600
    assert "SELESAI" not in m.stage_seconds
    assert m.hypotheses == 2 and m.hypotheses_rejected == 1 and m.proven_priority == 1
    assert m.tests == 2 and m.tests_done == 2 and m.backtracks == 1
    assert m.time_to_proven_s is not None and m.doc_status == "approved"
    assert m.ai_attempts == 1 and m.ai_invalid_attempts == 0 and m.ai_failures == 0


def test_ai_failure_counted_and_state_unchanged(session, case, cfg, settings):
    res = orchestrator.handle_message(session, case, "halo", None, FakeProvider(["bukan json"] * 3), cfg, settings)
    assert not res.ok
    m = case_metrics(session, case)
    assert m.ai_attempts == 3 and m.ai_invalid_attempts == 3 and m.ai_failures == 1
    assert case.stage == "DATA"


def test_summary_counts_and_approval_pct(session, case, cfg, settings):
    build_doc_case(session, case, cfg)
    doc = workflow.generate_draft(session, case, FakeProvider(), Actor.IT, cfg, settings).doc
    workflow.submit_for_review(session, doc, Actor.IT)
    workflow.approve(session, doc, "Budi", Actor.IT, cfg, settings)
    c2 = build_doc_case(session, board.create_case(session, "Kasus 2", "TKT-002"), cfg)
    d2 = workflow.generate_draft(session, c2, FakeProvider(), Actor.IT, cfg, settings).doc
    workflow.submit_for_review(session, d2, Actor.IT)
    workflow.reject(session, d2, "Budi", "Duplikat", Actor.IT, cfg)
    board.create_case(session, "Kasus 3 terbuka")

    sm = summary(session)
    assert sm["total"] == 3 and sm["closed"] == 2 and sm["open"] == 1 and sm["open_by_stage"]["DATA"] == 1
    assert sm["doc_approval_pct"] == 50 and sm["docs"]["approved"] == 1 and sm["docs"]["rejected"] == 1
    assert sm["first_hypothesis_proven"] == 2 and sm["resolved_with_root_cause"] == 2
    assert sm["cases_with_backtrack"] == 2 and sm["avg_hypotheses"] == 2
    assert summary(session, days=7)["total"] == 3
    assert sm["closed_by_resolution"]["solved"] == 2 and sm["closed_by_resolution"]["duplicate"] == 0
    old = session.get(Case, 3); old.created_at = old.created_at - timedelta(days=40); session.add(old); session.commit()
    assert summary(session, days=30)["total"] == 2


def test_export_case_json(session, case, cfg, settings):
    build_doc_case(session, case, cfg)
    data = json.loads(json.dumps(export_case(session, case.id)))  # harus bisa diserialisasi
    assert data["case"]["id"] == case.id and len(data["hypotheses"]) == 2
    assert all("tests" in h for h in data["hypotheses"]) and data["metrics"]["backtracks"] == 1
    assert data["stage_transitions"] and data["timeline"] and len(data["fields"]) >= 5
    assert all("raw_response" not in r for r in data["ai_calls"])
    with pytest.raises(LookupError):
        export_case(session, 999)


def test_backup_zip_is_restorable(tmp_path, settings, cfg):
    db = tmp_path / "live.db"
    st = settings.model_copy(update={"database_url": f"sqlite:///{db}"})
    engine = make_engine(st.database_url)
    init_db(engine)
    with Session(engine) as s:
        board.create_case(s, "Kasus backup", "TKT-B1", cfg)
        (st.data_dir / "attachments" / "1").mkdir(parents=True)
        (st.data_dir / "attachments" / "1" / "a.txt").write_text("lampiran")
        st.kb_dir.mkdir(parents=True, exist_ok=True)
        (st.kb_dir / "0001-artikel.md").write_text("# artikel")
        (st.kb_dir / "x.md.tmp").write_text("sisa")
        # server masih memegang koneksi saat backup (WAL) → snapshot tetap konsisten
        path, manifest = make_backup(st, tmp_path / "backups")
    engine.dispose()

    assert path.name.startswith("backup-") and path.suffix == ".zip"
    with zipfile.ZipFile(path) as zf:
        names = set(zf.namelist())
        assert {"data/app.db", "manifest.json", "data/attachments/1/a.txt", "kb/0001-artikel.md"} <= names
        assert "kb/x.md.tmp" not in names and not any(n.endswith((".env", "-wal", "-shm")) for n in names)
        zf.extract("data/app.db", tmp_path / "restore")
    assert manifest["tables"]["cases"] == 1 and manifest["files"]["attachments"] == 1
    conn = sqlite3.connect(tmp_path / "restore" / "data" / "app.db")
    try:
        assert conn.execute("SELECT title FROM cases").fetchone()[0] == "Kasus backup"
        assert conn.execute("PRAGMA journal_mode").fetchone()[0] == "delete"
    finally:
        conn.close()


def test_backup_rejects_memory_db(settings, tmp_path):
    with pytest.raises(ValueError):
        make_backup(settings.model_copy(update={"database_url": "sqlite:///:memory:"}), tmp_path)


def test_timeline_has_ai_error_kind(session, case, cfg, settings):
    orchestrator.handle_message(session, case, "halo", None, FakeProvider(["x"] * 3), cfg, settings)
    ev = session.exec(select(TimelineEvent).where(TimelineEvent.kind == "ai_error")).one()
    assert ev.actor == Actor.SYSTEM and session.exec(select(AICallLog)).all()


def test_unresolved_closures_excluded_from_resolution_time(session, case, cfg, settings):
    from app.domain import state_machine as sm_

    build_doc_case(session, case, cfg)
    doc = workflow.generate_draft(session, case, FakeProvider(), Actor.IT, cfg, settings).doc
    workflow.submit_for_review(session, doc, Actor.IT)
    workflow.approve(session, doc, "Budi", Actor.IT, cfg, settings)
    dup = board.create_case(session, "Kasus duplikat")
    dup.created_at = dup.created_at - timedelta(days=10)
    session.add(dup); session.commit()
    sm_.close_unresolved(session, dup, "duplicate", "Duplikat dari KS-0001", Actor.IT)

    m = summary(session)
    assert m["closed"] == 2 and m["closed_by_resolution"]["duplicate"] == 1
    # durasi 10 hari milik kasus duplikat tidak ikut median penyelesaian
    assert m["median_resolution_s"] < 86400
    assert m["avg_hypotheses"] == 2
