"""Metrik per kasus dan ringkasan. Semua dihitung dari tabel yang ada (tanpa kolom baru)."""

from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime, timedelta
from statistics import median

from sqlmodel import Session, func, select

from app.domain.stages import Stage
from app.models import (AICallLog, Attachment, Case, CaseResolution, CaseStatus, DocStatus, Hypothesis, HypothesisStatus,
                        HypothesisTest, KBDocument, Message, StageTransition, TestOutcome, TimelineEvent, utcnow)

WORK_STAGES = [s for s in Stage if s != Stage.SELESAI]


def aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def fmt_duration(seconds: float | None) -> str:
    if seconds is None:
        return "–"
    m = int(seconds // 60)
    d, rem = divmod(m, 60 * 24)
    h, mi = divmod(rem, 60)
    if d:
        return f"{d} h {h} j"
    if h:
        return f"{h} j {mi} m"
    return f"{mi} m" if mi else "< 1 m"


@dataclass
class CaseMetrics:
    case_id: int
    title: str
    stage: str
    status: str
    resolution: str | None  # solved | duplicate | ... (kasus tertutup)
    created_at: str
    closed_at: str | None
    duration_s: float | None  # sampai selesai; kasus terbuka: umur sampai sekarang
    time_to_proven_s: float | None  # dibuat → hipotesis pertama terbukti
    stage_seconds: dict[str, float] = field(default_factory=dict)  # total waktu per tahap (termasuk kunjungan ulang)
    hypotheses: int = 0
    hypotheses_rejected: int = 0
    proven_priority: int | None = None
    tests: int = 0
    tests_done: int = 0
    backtracks: int = 0
    messages_it: int = 0
    messages_ai: int = 0
    attachments: int = 0
    ai_attempts: int = 0
    ai_invalid_attempts: int = 0
    ai_failures: int = 0  # gagal setelah semua retry
    doc_status: str | None = None

    def as_dict(self) -> dict:
        return asdict(self)


def case_metrics(s: Session, case: Case, now: datetime | None = None) -> CaseMetrics:
    now = now or utcnow()
    created, closed = aware(case.created_at), aware(case.closed_at)
    end = closed or now

    stage_seconds: dict[str, float] = {}
    cur_stage, since = Stage.DATA.value, created
    trans = s.exec(select(StageTransition).where(StageTransition.case_id == case.id).order_by(StageTransition.id)).all()
    for t in trans:
        at = aware(t.at)
        stage_seconds[cur_stage] = stage_seconds.get(cur_stage, 0.0) + (at - since).total_seconds()
        cur_stage, since = t.to_stage, at
    if cur_stage != Stage.SELESAI.value:
        stage_seconds[cur_stage] = stage_seconds.get(cur_stage, 0.0) + (end - since).total_seconds()

    proven_ev = None
    for ev in s.exec(select(TimelineEvent).where(TimelineEvent.case_id == case.id, TimelineEvent.kind == "hypothesis")
                     .order_by(TimelineEvent.id)).all():
        if (ev.payload or {}).get("to") == HypothesisStatus.PROVEN.value:
            proven_ev = ev
            break

    hyps = s.exec(select(Hypothesis).where(Hypothesis.case_id == case.id)).all()
    proven = [h for h in hyps if h.status == HypothesisStatus.PROVEN]
    hyp_ids = [h.id for h in hyps]
    tests = s.exec(select(HypothesisTest).where(HypothesisTest.hypothesis_id.in_(hyp_ids))).all() if hyp_ids else []
    msgs = s.exec(select(Message.role).where(Message.case_id == case.id)).all()
    logs = s.exec(select(AICallLog.ok).where(AICallLog.case_id == case.id)).all()
    doc = s.exec(select(KBDocument).where(KBDocument.case_id == case.id).order_by(KBDocument.id.desc())).first()

    return CaseMetrics(
        case_id=case.id, title=case.title, stage=case.stage, status=case.status.value,
        resolution=case.resolution.value if case.resolution else None,
        created_at=created.isoformat(), closed_at=closed.isoformat() if closed else None,
        duration_s=(end - created).total_seconds(),
        time_to_proven_s=(aware(proven_ev.ts) - created).total_seconds() if proven_ev else None,
        stage_seconds=stage_seconds,
        hypotheses=len(hyps), hypotheses_rejected=sum(h.status == HypothesisStatus.REJECTED for h in hyps),
        proven_priority=min((h.priority for h in proven), default=None),
        tests=len(tests), tests_done=sum(t.outcome != TestOutcome.PENDING for t in tests),
        backtracks=sum(t.direction == "back" for t in trans),
        messages_it=sum(r == "it" for r in msgs), messages_ai=sum(r == "ai" for r in msgs),
        attachments=s.exec(select(func.count()).select_from(Attachment).where(Attachment.case_id == case.id)).one(),
        ai_attempts=len(logs), ai_invalid_attempts=sum(not ok for ok in logs),
        ai_failures=s.exec(select(func.count()).select_from(TimelineEvent)
                           .where(TimelineEvent.case_id == case.id, TimelineEvent.kind == "ai_error")).one(),
        doc_status=doc.status.value if doc else None,
    )


def _med(values: list[float]) -> float | None:
    return median(values) if values else None


def summary(s: Session, days: int | None = None, now: datetime | None = None) -> dict:
    now = now or utcnow()
    q = select(Case).order_by(Case.id.desc())
    if days:
        q = q.where(Case.created_at >= now - timedelta(days=days))
    cases = s.exec(q).all()
    per = [case_metrics(s, c, now) for c in cases]
    closed = [m for m in per if m.status == CaseStatus.CLOSED.value]
    # Durasi & jumlah hipotesis hanya bermakna untuk kasus yang benar-benar diselesaikan (bukan duplikat/batal).
    solved = [m for m in closed if m.resolution == CaseResolution.SOLVED.value]
    resolved = [m for m in solved if m.proven_priority is not None]  # selesai dengan akar masalah terbukti

    ids = [c.id for c in cases]
    docs = s.exec(select(KBDocument).where(KBDocument.case_id.in_(ids))).all() if ids else []
    doc_counts = {st.value: sum(d.status == st for d in docs) for st in DocStatus}
    decided = doc_counts["approved"] + doc_counts["rejected"]
    attempts = sum(m.ai_attempts for m in per)
    invalid = sum(m.ai_invalid_attempts for m in per)

    return {
        "days": days,
        "per_case": per,
        "total": len(per),
        "open": len(per) - len(closed),
        "closed": len(closed),
        "open_by_stage": {st.value: sum(m.stage == st.value and m.status != "closed" for m in per) for st in WORK_STAGES},
        "closed_by_resolution": {r.value: sum(m.resolution == r.value for m in closed) for r in CaseResolution},
        "median_resolution_s": _med([m.duration_s for m in solved]),
        "median_time_to_proven_s": _med([m.time_to_proven_s for m in per if m.time_to_proven_s is not None]),
        "median_stage_s": {st.value: _med([m.stage_seconds[st.value] for m in solved if st.value in m.stage_seconds])
                           for st in WORK_STAGES},
        "avg_hypotheses": (sum(m.hypotheses for m in solved) / len(solved)) if solved else None,
        "first_hypothesis_proven": sum(m.proven_priority == 1 for m in resolved),
        "resolved_with_root_cause": len(resolved),
        "cases_with_backtrack": sum(m.backtracks > 0 for m in per),
        "backtracks": sum(m.backtracks for m in per),
        "ai_attempts": attempts,
        "ai_invalid_attempts": invalid,
        "ai_failures": sum(m.ai_failures for m in per),
        "docs": doc_counts,
        "doc_approval_pct": round(100 * doc_counts["approved"] / decided) if decided else None,
    }
