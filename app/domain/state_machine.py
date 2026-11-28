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
    CaseResolution,
    CaseStatus,
    DocStatus,
    FieldStatus,
    HypothesisStatus,
    KBDocument,
    RESOLUTION_LABEL,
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
        case.status, case.closed_at, case.resolution = CaseStatus.CLOSED, utcnow(), CaseResolution.SOLVED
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


# Tahap yang masih boleh "tutup tanpa solusi". Di DOKUMENTASI masalah sudah terselesaikan.
CLOSABLE_STAGES = (Stage.DATA, Stage.HIPOTESIS, Stage.UJI, Stage.SOLUSI, Stage.VERIFIKASI)


def can_close(case: Case) -> bool:
    return case.status == CaseStatus.OPEN and Stage(case.stage) in CLOSABLE_STAGES


def can_reopen(case: Case) -> bool:
    return case.status == CaseStatus.CLOSED and case.resolution not in (None, CaseResolution.SOLVED)


def close_unresolved(s: Session, case: Case, resolution: CaseResolution | str, reason: str, actor: Actor) -> None:
    """Tutup kasus tanpa solusi (duplikat, hilang sendiri, salah lapor, dibatalkan). Alasan wajib."""
    if actor != Actor.IT:
        raise ForbiddenActor("Hanya IT yang boleh menutup kasus")
    try:
        resolution = CaseResolution(resolution)
    except ValueError:
        raise DomainError("Alasan penutupan tidak valid")
    if resolution == CaseResolution.SOLVED:
        raise DomainError("Kasus terselesaikan ditutup lewat alur tahap, bukan tombol tutup")
    reason = (reason or "").strip()
    if not reason:
        raise DomainError("Keterangan penutupan wajib diisi")
    if not can_close(case):
        raise DomainError("Kasus ini tidak bisa ditutup tanpa solusi (sudah selesai atau di tahap Dokumentasi)")
    old = case.stage
    case.stage, case.status, case.closed_at, case.resolution = Stage.SELESAI.value, CaseStatus.CLOSED, utcnow(), resolution
    s.add(case)
    s.add(StageTransition(case_id=case.id, from_stage=old, to_stage=Stage.SELESAI.value, direction="close", reason=reason))
    board.log_event(s, case, "stage", f"Ditutup tanpa solusi: {RESOLUTION_LABEL[resolution]}", actor,
                    {"resolution": resolution.value, "reason": reason, "from": old})
    s.commit()


def reopen(s: Session, case: Case, reason: str, actor: Actor) -> Stage:
    """Buka kembali kasus yang ditutup tanpa solusi; kembali ke tahap sebelum ditutup."""
    if actor != Actor.IT:
        raise ForbiddenActor("Hanya IT yang boleh membuka kembali kasus")
    reason = (reason or "").strip()
    if not reason:
        raise DomainError("Alasan membuka kembali wajib diisi")
    if not can_reopen(case):
        raise DomainError("Hanya kasus yang ditutup tanpa solusi yang bisa dibuka kembali")
    closed = last_close(s, case)
    target = Stage(closed.from_stage) if closed else Stage.DATA
    case.stage, case.status, case.closed_at, case.resolution = target.value, CaseStatus.OPEN, None, None
    s.add(case)
    s.add(StageTransition(case_id=case.id, from_stage=Stage.SELESAI.value, to_stage=target.value, direction="reopen",
                          reason=reason))
    board.log_event(s, case, "stage", f"Dibuka kembali → {target.value}", actor, {"reason": reason})
    s.commit()
    return target


def last_close(s: Session, case: Case) -> StageTransition | None:
    """Transisi "tutup tanpa solusi" terakhir, hanya bila kasus masih dalam keadaan itu."""
    if not can_reopen(case):
        return None
    return s.exec(select(StageTransition).where(StageTransition.case_id == case.id, StageTransition.direction == "close")
                  .order_by(StageTransition.id.desc())).first()


def stage_overview(case: Case, cfg: StagesConfig | None = None, closed_from: str | None = None) -> list[dict[str, str]]:
    """Untuk stepper UI: done / active / pending / skipped.

    `closed_from`: tahap saat kasus ditutup tanpa solusi; tahap sesudahnya (kecuali SELESAI) = skipped.
    """
    cfg = cfg or get_config()
    cur = Stage(case.stage).index
    stop = Stage(closed_from).index if closed_from and can_reopen(case) else None
    out = []
    for sd in cfg.stages:
        i = sd.key.index
        if stop is not None and stop < i < cur:
            state = "skipped"
        else:
            state = "done" if i < cur or case.status == CaseStatus.CLOSED else "active" if i == cur else "pending"
        out.append({"key": sd.key.value, "label": sd.label, "state": state})
    return out
