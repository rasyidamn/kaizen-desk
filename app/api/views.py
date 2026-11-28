"""Membangun respons API dari model + domain. Kemampuan UI (capabilities) ditentukan di sini, bukan di frontend."""

from collections import Counter

from sqlmodel import Session, func, select

from app.ai import orchestrator
from app.api import schemas as S
from app.attachments import ALLOWED
from app.domain import board, state_machine as sm
from app.domain.stages import Stage, get_config
from app.kb.render import to_markdown
from app.kb.sections import REQUIRED_FOR_REVIEW, SECTIONS
from app.kb.workflow import EDITABLE, current_doc
from app.models import (Actor, Attachment, Case, CaseStatus, DocStatus, KBDocument, Message, StageTransition,
                        TimelineEvent)
from app.settings import Settings


def _stage_labels() -> dict[str, str]:
    return {sd.key.value: sd.label for sd in get_config().stages}


def last_activity_map(s: Session) -> dict[int, object]:
    return dict(s.exec(select(TimelineEvent.case_id, func.max(TimelineEvent.ts)).group_by(TimelineEvent.case_id)).all())


CASE_CODE_PREFIX = "KS-"


def case_code(case_id: int) -> str:
    """Kode kasus tetap untuk user (mirip PROJ-123 di Jira). Cermin: frontend/src/lib/format.ts:caseCode."""
    return f"{CASE_CODE_PREFIX}{case_id:04d}"


def case_summary(case: Case, labels: dict[str, str], last: dict[int, object]) -> S.CaseSummary:
    return S.CaseSummary(
        id=case.id, code=case_code(case.id), title=case.title, ticket_no=case.ticket_no, stage=case.stage, stage_label=labels[case.stage],
        stage_index=Stage(case.stage).index, status=case.status.value, created_at=case.created_at,
        closed_at=case.closed_at, last_activity=last.get(case.id),
        reporter_name=case.reporter_name, reporter_contact=case.reporter_contact, hostname=case.hostname,
        department=case.department, priority=case.priority.value,
        resolution=case.resolution.value if case.resolution else None)


def attachment_view(a: Attachment) -> S.AttachmentView:
    return S.AttachmentView(id=a.id, message_id=a.message_id, original_name=a.original_name, mime=a.mime,
                            size=a.size, is_image=a.mime.startswith("image/"), created_at=a.created_at)


def case_detail(s: Session, case: Case, settings: Settings) -> S.CaseDetail:
    cfg = get_config()
    s.refresh(case)
    stage = Stage(case.stage)
    labels = _stage_labels()
    rows = board.get_fields(s, case, cfg)
    closed = sm.last_close(s, case)
    # Kasus ditutup tanpa solusi: tahap setelah titik penutupan dilewati, field-nya tidak ditampilkan.
    shown_upto = Stage(closed.from_stage) if closed else stage

    groups = []
    for sd in cfg.stages:
        if not sd.fields or sd.key.index > shown_upto.index:
            continue
        fields = []
        for f in sd.fields:
            r = rows[f.key]
            fields.append(S.FieldView(
                key=f.key, label=f.label, description=f.description, required=f.required, choices=f.choices,
                ai_writable=f.ai_writable, status=r.status.value, value=r.value, reason=r.reason,
                source=r.source.value if r.source else None, satisfied=sm.field_satisfied(r)))
        req = [x for x in fields if x.required]
        groups.append(S.FieldGroupView(stage=sd.key.value, label=sd.label, fields=fields,
                                       required_total=len(req), required_done=sum(x.satisfied for x in req)))

    hyps = []
    for h in board.list_hypotheses(s, case):
        tests = [S.TestView(id=t.id, step=t.step, expected_result=t.expected_result, actual_output=t.actual_output,
                            attachment_id=t.attachment_id, outcome=t.outcome.value, source=t.source.value,
                            created_at=t.created_at) for t in board.tests_for(s, h)]
        hyps.append(S.HypothesisView(id=h.id, priority=h.priority, statement=h.statement, rationale=h.rationale,
                                     status=h.status.value, evidence_note=h.evidence_note, source=h.source.value,
                                     tests=tests))

    atts = s.exec(select(Attachment).where(Attachment.case_id == case.id).order_by(Attachment.id)).all()
    by_msg: dict[int, list[S.AttachmentView]] = {}
    for a in atts:
        if a.message_id:
            by_msg.setdefault(a.message_id, []).append(attachment_view(a))
    msgs = s.exec(select(Message).where(Message.case_id == case.id).order_by(Message.id)).all()
    messages = [S.MessageView(id=m.id, role=m.role.value, stage=m.stage, content=m.content, ai_payload=m.ai_payload,
                              attachments=by_msg.get(m.id, []), created_at=m.created_at) for m in msgs]

    timeline = s.exec(select(TimelineEvent).where(TimelineEvent.case_id == case.id)
                      .order_by(TimelineEvent.id.desc()).limit(100)).all()
    visits = Counter([Stage.DATA.value] + [t.to_stage for t in s.exec(
        select(StageTransition).where(StageTransition.case_id == case.id)).all()])
    gate = sm.evaluate_gate(s, case, cfg)
    doc = current_doc(s, case) if stage in (Stage.DOKUMENTASI, Stage.SELESAI) else None
    is_open = case.status == CaseStatus.OPEN
    last = last_activity_map(s)

    return S.CaseDetail(
        **case_summary(case, labels, last).model_dump(),
        stages=[S.StageView(**st, visits=visits.get(st["key"], 0))
                for st in sm.stage_overview(case, cfg, closed.from_stage if closed else None)],
        gate=S.GateView(ok=gate.ok, unmet=gate.unmet),
        reverts=[r.value for r in sm.allowed_reverts(case, cfg)] if is_open else [],
        close_reason=closed.reason if closed else None,
        suggest_advance=bool(msgs and msgs[-1].role == Actor.AI and (msgs[-1].ai_payload or {}).get("suggest_advance")),
        retry_message_id=msgs[-1].id if msgs and msgs[-1].role == Actor.IT and stage in orchestrator.SCHEMAS else None,
        field_groups=groups, hypotheses=hyps, messages=messages,
        attachments=[attachment_view(a) for a in atts],
        timeline=[S.TimelineView(id=e.id, ts=e.ts, kind=e.kind, summary=e.summary, actor=e.actor.value) for e in timeline],
        doc=S.DocBrief(id=doc.id, status=doc.status.value) if doc else None,
        capabilities=S.Capabilities(
            editable=is_open, can_edit_hyps=is_open and stage == Stage.HIPOTESIS, is_uji=is_open and stage == Stage.UJI,
            ai_enabled=is_open and stage in orchestrator.SCHEMAS,
            can_generate_doc=stage == Stage.DOKUMENTASI and (doc is None or doc.status == DocStatus.DRAFT),
            can_close=sm.can_close(case), can_reopen=sm.can_reopen(case)),
        max_upload_mb=settings.max_upload_mb,
        allowed_extensions=sorted(ALLOWED),
    )


def doc_view(s: Session, doc: KBDocument) -> S.DocView:
    s.refresh(doc)
    case = s.get(Case, doc.case_id)
    return S.DocView(
        id=doc.id, case_id=case.id, case_title=case.title, status=doc.status.value, sections=dict(doc.sections or {}),
        section_defs=[S.SectionDef(key=x.key, label=x.label, owner=x.owner, rows=x.rows,
                                   required=x.key in REQUIRED_FOR_REVIEW) for x in SECTIONS],
        editable=doc.status in EDITABLE, reviewer_name=doc.reviewer_name, review_note=doc.review_note,
        exported_path=doc.exported_path, markdown=to_markdown(doc, case), updated_at=doc.updated_at)
