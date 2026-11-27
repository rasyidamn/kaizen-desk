"""State machine tahapan kasus. Pindah tahap hanya lewat advance()/revert() dengan aktor IT."""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from sqlmodel import Session, select

from app.domain import board
from app.domain.errors import DomainError, ForbiddenActor, GateBlocked
from app.domain.stages import Stage, StagesConfig, get_config
from app.models import (
    Actor,
    Case,
    CaseStatus,
    DocStatus,
    FieldStatus,
    HypothesisStatus,
    KBDocument,
    StageTransition,
    TestOutcome,
    utcnow,
)

GuardFn = Callable[[Session, Case, dict[str, Any], StagesConfig], list[str]]


def _g_hypotheses_count(s, case, p, cfg):
    n = len(board.active_hypotheses(s, case))
    lo, hi = p.get("min", 1), p.get("max", 99)
    return [] if lo <= n <= hi else [f"Jumlah hipotesis aktif harus {lo}–{hi} (sekarang {n})"]


def _g_unique_priorities(s, case, p, cfg):
    prios = [h.priority for h in board.active_hypotheses(s, case)]
    return [] if sorted(prios) == list(range(1, len(prios) + 1)) else ["Urutan prioritas hipotesis harus unik 1..n"]


def _g_requires_proven(s, case, p, cfg):
    proven = [h for h in board.list_hypotheses(s, case) if h.status == HypothesisStatus.PROVEN]
    return [] if proven else ["Belum ada hipotesis berstatus terbukti"]


def _g_proven_has_evidence(s, case, p, cfg):
    out = []
    for h in board.list_hypotheses(s, case):
        if h.status != HypothesisStatus.PROVEN:
            continue
        if not any(t.outcome == TestOutcome.SUPPORTS for t in board.tests_for(s, h)):
            out.append(f"Hipotesis #{h.priority} terbukti tapi belum ada hasil uji yang mendukung")
    return out


def _g_field_equals(s, case, p, cfg):
    row = board.get_fields(s, case, cfg).get(p["key"])
    _, fdef = cfg.field(p["key"])
    if row and row.status == FieldStatus.FILLED and row.value == p["value"]:
        return []
    return [f"'{fdef.label}' harus '{p['value']}'"]


def _g_kb_document_final(s, case, p, cfg):
    docs = s.exec(select(KBDocument).where(KBDocument.case_id == case.id)).all()
    if any(d.status in (DocStatus.APPROVED, DocStatus.REJECTED) for d in docs):
        return []
    return ["Dokumen KB belum disetujui atau ditolak"]


GUARDS: dict[str, GuardFn] = {
    "hypotheses_count": _g_hypotheses_count,
    "unique_priorities": _g_unique_priorities,
    "requires_proven_hypothesis": _g_requires_proven,
    "proven_has_evidence": _g_proven_has_evidence,
    "field_equals": _g_field_equals,
    "kb_document_final": _g_kb_document_final,
}

# Aturan yang tidak bisa dimatikan lewat config: syarat untuk MASUK ke suatu tahap.
ENTRY_INVARIANTS: dict[Stage, list[str]] = {
    Stage.SOLUSI: ["requires_proven_hypothesis"],
}


@dataclass
class GateResult:
    ok: bool
    unmet: list[str] = field(default_factory=list)


def field_satisfied(row) -> bool:
    if row.status == FieldStatus.FILLED:
        return bool((row.value or "").strip())
    if row.status in (FieldStatus.UNKNOWN, FieldStatus.NOT_RELEVANT):
        return bool((row.reason or "").strip())
    return False


def evaluate_gate(s: Session, case: Case, cfg: StagesConfig | None = None) -> GateResult:
    """Cek syarat pindah dari tahap saat ini ke tahap berikutnya. Tanpa efek samping."""
    cfg = cfg or get_config()
    stage = Stage(case.stage)
    nxt = stage.next()
    if nxt is None:
        return GateResult(False, ["Kasus sudah selesai"])
    sdef = cfg.stage(stage)
    rows = board.get_fields(s, case, cfg)
    unmet = [f"Field '{f.label}' belum terpenuhi" for f in sdef.fields if f.required and not field_satisfied(rows[f.key])]
    for g in sdef.guards:
        unmet += GUARDS[g.name](s, case, g.params, cfg)
    configured = {g.name for g in sdef.guards}
    for name in ENTRY_INVARIANTS.get(nxt, []):
        if name not in configured:
            unmet += GUARDS[name](s, case, {}, cfg)
    return GateResult(not unmet, unmet)


def advance(s: Session, case: Case, actor: Actor, cfg: StagesConfig | None = None) -> Stage:
    if actor != Actor.IT:
        raise ForbiddenActor("Hanya IT yang boleh memindahkan tahap (tombol Lanjut)")
    cfg = cfg or get_config()
    gate = evaluate_gate(s, case, cfg)
    if not gate.ok:
        raise GateBlocked(gate.unmet)
    old, new = Stage(case.stage), Stage(case.stage).next()
    case.stage = new.value
    if new == Stage.SELESAI:
        case.status, case.closed_at = CaseStatus.CLOSED, utcnow()
    s.add(case)
    s.add(StageTransition(case_id=case.id, from_stage=old.value, to_stage=new.value, direction="forward"))
    board.log_event(s, case, "stage", f"Tahap {old.value} → {new.value}", actor)
    s.commit()
    return new


def allowed_reverts(case: Case, cfg: StagesConfig | None = None) -> list[Stage]:
    cfg = cfg or get_config()
    return list(cfg.stage(case.stage).reverts)


def revert(s: Session, case: Case, to_stage: Stage, reason: str, actor: Actor, cfg: StagesConfig | None = None) -> Stage:
    if actor != Actor.IT:
        raise ForbiddenActor("Hanya IT yang boleh mundur tahap")
    reason = (reason or "").strip()
    if not reason:
        raise DomainError("Alasan mundur tahap wajib diisi")
    to_stage = Stage(to_stage)
    if to_stage not in allowed_reverts(case, cfg):
        raise DomainError(f"Tidak boleh mundur dari {case.stage} ke {to_stage.value}")
    old = case.stage
    case.stage = to_stage.value
    s.add(case)
    s.add(StageTransition(case_id=case.id, from_stage=old, to_stage=to_stage.value, direction="back", reason=reason))
    board.log_event(s, case, "stage", f"Mundur {old} → {to_stage.value}", actor, {"reason": reason})
    s.commit()
    return to_stage


def stage_overview(case: Case, cfg: StagesConfig | None = None) -> list[dict[str, str]]:
    """Untuk kolom kiri UI: done / active / pending."""
    cfg = cfg or get_config()
    cur = Stage(case.stage).index
    out = []
    for sd in cfg.stages:
        i = sd.key.index
        state = "done" if i < cur or case.status == CaseStatus.CLOSED else "active" if i == cur else "pending"
        out.append({"key": sd.key.value, "label": sd.label, "state": state})
    return out
