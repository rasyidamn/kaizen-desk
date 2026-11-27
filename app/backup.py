"""Backup zip (snapshot SQLite via backup API + lampiran + log + kb/) dan ekspor JSON satu kasus."""

import json
import sqlite3
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from sqlmodel import Session, select

from app.metrics import case_metrics
from app.models import (AICallLog, Attachment, Case, CaseField, Hypothesis, HypothesisTest, KBDocument, Message,
                        StageTransition, TimelineEvent, utcnow)
from app.settings import ROOT, Settings

FORMAT_VERSION = 1


def sqlite_path(settings: Settings) -> Path:
    url = settings.database_url
    if not url.startswith("sqlite:///") or ":memory:" in url:
        raise ValueError(f"Backup hanya untuk database SQLite berbasis file (DATABASE_URL={url})")
    p = Path(url.removeprefix("sqlite:///"))
    return p if p.is_absolute() else ROOT / p


def _snapshot(src: Path, dst: Path) -> dict[str, int]:
    """Salinan konsisten walau server sedang berjalan (SQLite online backup API)."""
    if not src.exists():
        raise FileNotFoundError(f"Database tidak ditemukan: {src}")
    s_conn, d_conn = sqlite3.connect(src), sqlite3.connect(dst)
    try:
        s_conn.backup(d_conn)
        ok = d_conn.execute("PRAGMA integrity_check").fetchone()[0]
        d_conn.execute("PRAGMA journal_mode=DELETE")  # file tunggal, tanpa -wal/-shm
        names = [r[0] for r in d_conn.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        tables = {n: d_conn.execute(f'SELECT COUNT(*) FROM "{n}"').fetchone()[0] for n in names}
    finally:
        s_conn.close()
        d_conn.close()  # wajib ditutup sebelum folder sementara dihapus (Windows mengunci file terbuka)
    if ok != "ok":
        raise RuntimeError(f"Snapshot database rusak: {ok}")
    return tables


def _add_tree(zf: zipfile.ZipFile, base: Path, arc_prefix: str, skip_suffix: tuple[str, ...] = ()) -> int:
    n = 0
    if base.is_dir():
        for p in sorted(base.rglob("*")):
            if p.is_file() and not p.name.endswith(skip_suffix):
                zf.write(p, f"{arc_prefix}/{p.relative_to(base).as_posix()}")
                n += 1
    return n


def make_backup(settings: Settings, out_dir: Path) -> tuple[Path, dict]:
    """Buat backups/backup-YYYYMMDD-HHMMSS.zip. Isi: data/app.db, data/attachments/, data/logs/, kb/, manifest.json.
    .env tidak pernah ikut."""
    out_dir = settings.resolve(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(ZoneInfo(settings.timezone)).strftime("%Y%m%d-%H%M%S")
    target = out_dir / f"backup-{stamp}.zip"
    data_dir, kb_dir = settings.resolve(settings.data_dir), settings.resolve(settings.kb_dir)
    db = sqlite_path(settings)

    with tempfile.TemporaryDirectory() as tmp:
        snap = Path(tmp) / "app.db"
        tables = _snapshot(db, snap)
        part = target.with_suffix(".zip.part")
        with zipfile.ZipFile(part, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(snap, "data/app.db")
            counts = {
                "attachments": _add_tree(zf, data_dir / "attachments", "data/attachments"),
                "logs": _add_tree(zf, data_dir / "logs", "data/logs"),
                "kb": _add_tree(zf, kb_dir, "kb", skip_suffix=(".tmp", ".gitkeep")),
            }
            manifest = {"format": FORMAT_VERSION, "created_at": utcnow().isoformat(), "source_db": str(db),
                        "tables": tables, "files": counts}
            zf.writestr("manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False))
        part.replace(target)
    return target, manifest


# ---------- ekspor satu kasus ----------

def _dump(rows) -> list[dict]:
    return [r.model_dump(mode="json") for r in rows]


def export_case(s: Session, case_id: int) -> dict:
    case = s.get(Case, case_id)
    if not case:
        raise LookupError(f"Kasus #{case_id} tidak ditemukan")
    where = lambda m: select(m).where(m.case_id == case_id).order_by(m.id)  # noqa: E731
    hyps = s.exec(where(Hypothesis)).all()
    hyp_out = []
    for h in hyps:
        d = h.model_dump(mode="json")
        d["tests"] = _dump(s.exec(select(HypothesisTest).where(HypothesisTest.hypothesis_id == h.id)
                                  .order_by(HypothesisTest.id)).all())
        hyp_out.append(d)
    ai_logs = [{k: v for k, v in r.model_dump(mode="json").items() if k != "raw_response"}
               for r in s.exec(where(AICallLog)).all()]  # respons mentah tetap di data/logs/ai_raw.jsonl
    return {
        "format": FORMAT_VERSION,
        "exported_at": utcnow().isoformat(),
        "case": case.model_dump(mode="json"),
        "metrics": case_metrics(s, case).as_dict(),
        "fields": _dump(s.exec(where(CaseField)).all()),
        "hypotheses": hyp_out,
        "messages": _dump(s.exec(where(Message)).all()),
        "attachments": _dump(s.exec(where(Attachment)).all()),  # metadata saja; file ada di data/attachments
        "stage_transitions": _dump(s.exec(where(StageTransition)).all()),
        "timeline": _dump(s.exec(where(TimelineEvent)).all()),
        "ai_calls": ai_logs,
        "kb_documents": _dump(s.exec(where(KBDocument)).all()),
    }
