"""Alur chat: simpan pesan IT → panggil AI → terapkan output tervalidasi lewat board.

Output AI hanya bisa: mengisi field (sebagai AI) dan menambah hipotesis. Tidak ada jalur ke
status hipotesis atau pindah tahap. Bila output tidak valid, state kasus tidak berubah.
"""

import hashlib
import json
from dataclasses import dataclass, field

from sqlmodel import Session

from app import attachments as att_mod
from app.ai.prompting import allowed_field_keys, build_prompt
from app.ai.providers.base import Provider
from app.ai.schemas import (DataOutput, HypothesisOutput, SolutionOutput, StageOutput, TestOutput,
                            VerificationOutput)
from app.ai.structured import AIOutputError, call_structured
from app.domain import board
from app.domain.errors import DomainError
from app.domain.stages import Stage, StagesConfig, get_config
from app.models import Actor, AICallLog, Case, HypothesisStatus, Message, TestOutcome, utcnow
from app.settings import Settings, get_settings

SCHEMAS: dict[Stage, type[StageOutput]] = {
    Stage.DATA: DataOutput, Stage.HIPOTESIS: HypothesisOutput, Stage.UJI: TestOutput,
    Stage.SOLUSI: SolutionOutput, Stage.VERIFIKASI: VerificationOutput,
}
CHANGES_SYSTEM_PREFIX = "⚠ Mengubah sistem: "


@dataclass
class ChatResult:
    ok: bool
    it_message: Message
    ai_message: Message | None = None
    applied: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    error: str | None = None


def post_it_message(s: Session, case: Case, text: str, files: list[tuple[str, bytes]] | None = None,
                    settings: Settings | None = None) -> Message:
    settings = settings or get_settings()
    files = files or []
    text = (text or "").strip()
    if not text and not files:
        raise DomainError("Pesan kosong")
    for name, data in files:  # validasi semua dulu supaya tidak tersimpan sebagian
        att_mod.validate_upload(name, data, settings)
    msg = Message(case_id=case.id, stage=case.stage, role=Actor.IT, content=text or "(lampiran)")
    s.add(msg)
    s.commit()
    s.refresh(msg)
    for name, data in files:
        att_mod.save_attachment(s, case, name, data, settings, message_id=msg.id)
    return msg


def _make_logger(s: Session, case: Case, digest: str, settings: Settings):
    log_dir = settings.resolve(settings.data_dir) / "logs"

    def on_attempt(attempt: int, raw: str, error: str | None) -> None:
        s.add(AICallLog(case_id=case.id, stage=case.stage, attempt=attempt, request_digest=digest,
                        raw_response=raw, validation_error=error, ok=error is None))
        s.commit()
        log_dir.mkdir(parents=True, exist_ok=True)
        with (log_dir / "ai_raw.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps({"ts": utcnow().isoformat(), "case_id": case.id, "stage": case.stage,
                                "attempt": attempt, "digest": digest, "ok": error is None,
                                "error": error, "raw": raw}, ensure_ascii=False) + "\n")

    return on_attempt


def _norm(t: str) -> str:
    return " ".join(t.lower().split())


def _apply(s: Session, case: Case, out: StageOutput, cfg: StagesConfig, res: ChatResult) -> None:
    for ef in out.extracted_fields:
        try:
            if board.set_field_value(s, case, ef.key, ef.value, Actor.AI, cfg):
                res.applied.append(f"field:{ef.key}")
            else:
                res.skipped.append(f"field:{ef.key} (sudah diisi IT)")
        except DomainError as e:
            res.skipped.append(f"field:{ef.key} ({e})")

    if isinstance(out, HypothesisOutput) and out.hypotheses and Stage(case.stage) == Stage.HIPOTESIS:
        hc = next((g.params for g in cfg.stage(Stage.HIPOTESIS).guards if g.name == "hypotheses_count"), {"max": 3})
        slots = hc["max"] - len(board.active_hypotheses(s, case))
        existing = {_norm(h.statement) for h in board.list_hypotheses(s, case)}
        for p in sorted(out.hypotheses, key=lambda h: h.priority):
            if _norm(p.statement) in existing:
                res.skipped.append(f"hipotesis duplikat: {p.statement[:60]}")
            elif slots <= 0:
                res.skipped.append(f"hipotesis melebihi batas: {p.statement[:60]}")
            else:
                h = board.add_hypothesis(s, case, p.statement, p.rationale, Actor.AI)
                res.applied.append(f"hipotesis:{h.id}")
                existing.add(_norm(p.statement))
                slots -= 1

    if isinstance(out, TestOutput) and out.proposed_tests and Stage(case.stage) == Stage.UJI:
        by_prio = {h.priority: h for h in board.active_hypotheses(s, case)
                   if h.status in (HypothesisStatus.OPEN, HypothesisStatus.TESTING)}
        for p in out.proposed_tests:
            h = by_prio.get(p.hypothesis_priority)
            if h is None:
                res.skipped.append(f"uji: hipotesis #{p.hypothesis_priority} tidak aktif")
            elif any(t.outcome == TestOutcome.PENDING for t in board.tests_for(s, h)):
                res.skipped.append(f"uji: hipotesis #{h.priority} masih punya uji yang belum dicatat")
            else:
                step = (CHANGES_SYSTEM_PREFIX + p.step) if p.changes_system else p.step
                t = board.add_test(s, case, h.id, step, p.expected_result, Actor.AI)
                res.applied.append(f"uji:{t.id}")


def run_ai(s: Session, case: Case, it_message: Message, provider: Provider,
           cfg: StagesConfig | None = None, settings: Settings | None = None) -> ChatResult:
    cfg, settings = cfg or get_config(), settings or get_settings()
    res = ChatResult(ok=False, it_message=it_message)
    schema = SCHEMAS.get(Stage(case.stage))
    if schema is None:
        res.error = f"Asisten AI untuk tahap {case.stage} belum tersedia"
        return res

    prompt = build_prompt(s, case, it_message, schema, cfg, settings)
    digest = hashlib.sha256(json.dumps([m.content for m in prompt.messages]).encode()).hexdigest()[:16]
    try:
        result = call_structured(provider, prompt.messages, schema, prompt.images,
                                 context={"allowed_field_keys": allowed_field_keys(case, cfg)},
                                 max_retries=settings.ai_max_retries,
                                 on_attempt=_make_logger(s, case, digest, settings))
    except AIOutputError as e:
        res.error = str(e)
        board.log_event(s, case, "ai_error", f"AI gagal di tahap {case.stage}", Actor.SYSTEM, {"error": str(e)[:500]})
        s.commit()
        return res

    out: StageOutput = result.data  # type: ignore[assignment]
    _apply(s, case, out, cfg, res)
    ai_msg = Message(case_id=case.id, stage=case.stage, role=Actor.AI, content=out.reply,
                     ai_payload=out.model_dump(mode="json"))
    s.add(ai_msg)
    s.commit()
    s.refresh(ai_msg)
    res.ok, res.ai_message = True, ai_msg
    return res


def handle_message(s: Session, case: Case, text: str, files: list[tuple[str, bytes]] | None,
                   provider: Provider, cfg: StagesConfig | None = None, settings: Settings | None = None) -> ChatResult:
    msg = post_it_message(s, case, text, files, settings)
    return run_ai(s, case, msg, provider, cfg, settings)
