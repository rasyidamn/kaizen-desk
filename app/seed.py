"""Isi database dengan kasus contoh dummy dari seed/cases.yaml."""

from pathlib import Path

import yaml
from sqlmodel import Session, select

from app import attachments as att_mod
from app.ai.schemas import DataOutput
from app.domain import board, state_machine as sm
from app.domain.stages import Stage, get_config
from app.models import (Actor, Case, CaseResolution, CaseStatus, FieldStatus, Hypothesis, HypothesisStatus, Message,
                        StageTransition, utcnow)
from app.settings import ROOT, Settings, get_settings

SEED_DIR = ROOT / "seed"


def seed(s: Session, settings: Settings | None = None, seed_dir: Path = SEED_DIR, force: bool = False) -> list[Case]:
    settings = settings or get_settings()
    if not force and s.exec(select(Case)).first():
        return []
    cfg = get_config()
    created = []
    for spec in yaml.safe_load((seed_dir / "cases.yaml").read_text(encoding="utf-8")):
        case = board.create_case(s, spec["title"], spec.get("ticket_no"), cfg, **spec.get("info", {}))
        for m in spec.get("messages", []):
            if m["role"] == "it":
                msg = Message(case_id=case.id, stage=Stage.DATA.value, role=Actor.IT, content=m["content"].strip())
            else:
                payload = DataOutput.model_validate(m["payload"]).model_dump(mode="json")
                msg = Message(case_id=case.id, stage=Stage.DATA.value, role=Actor.AI, content=payload["reply"], ai_payload=payload)
            s.add(msg)
            s.commit()
            s.refresh(msg)
            for rel in m.get("attachments", []):
                p = seed_dir / rel
                att_mod.save_attachment(s, case, p.name, p.read_bytes(), settings, message_id=msg.id)
        ai_keys = {f["key"] for m in spec.get("messages", []) if m["role"] == "ai" for f in m["payload"].get("extracted_fields", [])}
        for key, value in (spec.get("fields") or {}).items():
            board.set_field_value(s, case, key, value, Actor.AI if key in ai_keys else Actor.IT, cfg)
        for mk in spec.get("marks", []):
            board.mark_field(s, case, mk["key"], FieldStatus(mk["status"]), mk["reason"], Actor.IT, cfg)
        if spec.get("stage") == Stage.HIPOTESIS.value:
            sm.advance(s, case, Actor.IT, cfg)
            for h in spec.get("hypotheses", []):
                board.add_hypothesis(s, case, h["statement"], h["rationale"], Actor.AI)
        if closed := spec.get("closed"):
            _close_history(s, case, closed)
        created.append(case)
    return created


def _close_history(s: Session, case: Case, spec: dict) -> None:
    """Kasus riwayat untuk data contoh. `solved` dicatat langsung (tanpa gerbang, karena riwayat lengkap uji/dokumen
    tidak ikut di-seed); resolusi lain memakai state machine seperti di aplikasi."""
    resolution = CaseResolution(spec["resolution"])
    if resolution != CaseResolution.SOLVED:
        sm.close_unresolved(s, case, resolution, spec["reason"], Actor.IT)
        return
    s.add(Hypothesis(case_id=case.id, priority=1, statement=spec["root_cause"], rationale="Riwayat (data contoh)",
                     status=HypothesisStatus.PROVEN, evidence_note=spec.get("evidence"), source=Actor.IT))
    s.add(StageTransition(case_id=case.id, from_stage=case.stage, to_stage=Stage.SELESAI.value, direction="forward",
                          reason="Riwayat (data contoh)"))
    case.stage, case.status, case.closed_at, case.resolution = (Stage.SELESAI.value, CaseStatus.CLOSED, utcnow(),
                                                                CaseResolution.SOLVED)
    s.add(case)
    if steps := spec.get("solution_steps"):
        row = board.get_fields(s, case)["solution_steps"]
        row.value, row.status, row.source = steps, FieldStatus.FILLED, Actor.IT
        s.add(row)
    board.log_event(s, case, "stage", "Riwayat kasus selesai (data contoh)", Actor.SYSTEM)
    s.commit()
