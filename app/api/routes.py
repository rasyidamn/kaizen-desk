"""API JSON untuk frontend React (/api). Semua aksi memanggil fungsi domain yang sama; aktor selalu IT
(tidak ada endpoint yang bertindak sebagai AI). Mutasi kasus mengembalikan CaseResponse (papan terbaru)."""

import json
import re
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, FastAPI, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel
from sqlmodel import Session, select

from app import attachments as att_mod
from app.ai import orchestrator
from app.ai.providers.base import ProviderError
from app.api import schemas as S
from app.api.views import case_code, case_detail, case_summary, doc_view, last_activity_map, _stage_labels
from app.backup import export_case
from app.domain import board, state_machine as sm
from app.domain.errors import DomainError, ForbiddenActor, GateBlocked
from app.domain.options import get_departments
from app.domain.stages import Stage, get_config
from app.kb import workflow
from app.metrics import summary
from app.similar import similar_cases
from app.models import RESOLUTION_LABEL, Actor, Case, CaseResolution, CaseStatus, DocStatus, FieldStatus, HypothesisStatus, KBDocument, Message, TestOutcome
from app.settings import Settings
from app.api.deps import get_session, get_settings_dep, load_case

router = APIRouter(prefix="/api")
SessionDep = Annotated[Session, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings_dep)]


def install(app: FastAPI) -> None:
    """Error domain → JSON. Route HTML lama menangkap errornya sendiri, jadi handler ini praktis hanya untuk /api."""

    @app.exception_handler(GateBlocked)
    async def _gate(_: Request, e: GateBlocked):
        return JSONResponse({"detail": "Syarat tahap ini belum terpenuhi", "unmet": e.unmet}, status_code=409)

    @app.exception_handler(ForbiddenActor)
    async def _forbidden(_: Request, e: ForbiddenActor):
        return JSONResponse({"detail": str(e)}, status_code=403)

    @app.exception_handler(DomainError)
    async def _domain(_: Request, e: DomainError):
        return JSONResponse({"detail": str(e)}, status_code=400)

    app.include_router(router)

    @app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
    def _api_404(rest: str):
        raise HTTPException(404, "Endpoint API tidak ada")


def _ok(s: Session, case: Case, settings: Settings, notice: str | None = None, ai_error: str | None = None) -> S.CaseResponse:
    return S.CaseResponse(case=case_detail(s, case, settings), notice=notice, ai_error=ai_error)


# ---------- kasus ----------

PRIORITY_RANK = {"low": 0, "medium": 1, "high": 2, "critical": 3}
CODE_QUERY = re.compile(r"^(?:ks-?)?0*(\d{1,9})$", re.I)
SORT_DEFAULT_DIR = {"id": "asc", "stage": "asc", "activity": "desc", "priority": "desc"}


def _sort_cases(cases: list[Case], sort: str, direction: str, last: dict[int, object]) -> list[Case]:
    """Urutkan daftar kasus. Kasus tanpa aktivitas selalu di bawah saat sort=activity."""
    if sort not in SORT_DEFAULT_DIR:
        sort, direction = "activity", ""
    desc = (direction if direction in ("asc", "desc") else SORT_DEFAULT_DIR[sort]) == "desc"
    if sort == "id":
        return sorted(cases, key=lambda c: c.id, reverse=desc)
    if sort == "stage":
        return sorted(cases, key=lambda c: (Stage(c.stage).index, c.id), reverse=desc)
    if sort == "priority":  # pengurut kedua: kasus lama dulu pada prioritas sama
        return sorted(cases, key=lambda c: (PRIORITY_RANK[c.priority.value] * (-1 if desc else 1), c.id))
    with_ts = sorted((c for c in cases if last.get(c.id)), key=lambda c: (last[c.id], c.id), reverse=desc)
    return with_ts + sorted((c for c in cases if not last.get(c.id)), key=lambda c: c.id)


@router.get("/cases", response_model=S.CaseList)
def list_cases(s: SessionDep, q: str = "", status: str = "", stage: str = "", department: str = "",
               sort: str = "activity", dir: str = ""):
    base = select(Case).order_by(Case.id)
    if q.strip():
        like = f"%{q.strip()}%"
        cond = (Case.title.ilike(like) | Case.ticket_no.ilike(like) | Case.reporter_name.ilike(like)
                | Case.hostname.ilike(like))
        if m := CODE_QUERY.match(q.strip()):  # KS-0003, ks-3, 0003, 3
            cond = cond | (Case.id == int(m.group(1)))
        base = base.where(cond)
    if stage in {st.value for st in Stage}:
        base = base.where(Case.stage == stage)
    if department:
        base = base.where(Case.department == department)
    every = s.exec(base).all()
    counts = {"all": len(every), "open": sum(c.status == CaseStatus.OPEN for c in every),
              "closed": sum(c.status == CaseStatus.CLOSED for c in every)}
    items = [c for c in every if status not in ("open", "closed") or c.status.value == status]
    labels, last = _stage_labels(), last_activity_map(s)
    items = _sort_cases(items, sort, dir, last)
    return S.CaseList(items=[case_summary(c, labels, last) for c in items], counts=counts)


@router.post("/cases", response_model=S.CaseResponse, status_code=201)
def create_case(body: S.CaseInfo, s: SessionDep, settings: SettingsDep):
    info = body.model_dump()
    case = board.create_case(s, info.pop("title"), info.pop("ticket_no"), **info)
    return _ok(s, case, settings)


@router.patch("/cases/{case_id}", response_model=S.CaseResponse)
def update_case(case_id: int, body: S.CaseInfo, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    changed = board.update_case_info(s, case, Actor.IT, **body.model_dump())
    return _ok(s, case, settings, notice="Detail kasus disimpan." if changed else "Tidak ada perubahan.")


@router.get("/options", response_model=S.Options)
def options():
    return S.Options(departments=get_departments(), resolutions=[
        S.Option(value=r.value, label=RESOLUTION_LABEL[r]) for r in CaseResolution if r != CaseResolution.SOLVED])


@router.get("/cases/{case_id}/similar", response_model=list[S.SimilarCase])
def similar(case_id: int, s: SessionDep):
    """Kasus tertutup yang mirip (hanya untuk IT; tidak dikirim ke AI)."""
    return [S.SimilarCase(id=h.case_id, code=case_code(h.case_id), title=h.title, resolution=h.resolution,
                          closed_at=h.closed_at, matched=h.matched, root_cause=h.root_cause, solution=h.solution,
                          note=h.note, doc_id=h.doc_id)
            for h in similar_cases(s, load_case(s, case_id))]


@router.get("/cases/{case_id}", response_model=S.CaseDetail)
def get_case(case_id: int, s: SessionDep, settings: SettingsDep):
    return case_detail(s, load_case(s, case_id), settings)


@router.get("/cases/{case_id}/export")
def export(case_id: int, s: SessionDep):
    load_case(s, case_id)
    body = json.dumps(export_case(s, case_id), indent=2, ensure_ascii=False)
    return Response(body, media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="kasus-{case_id:04d}.json"'})


# ---------- chat ----------

def _run_ai(request: Request, s: Session, case: Case, msg: Message, settings: Settings) -> S.CaseResponse:
    if Stage(case.stage) not in orchestrator.SCHEMAS:
        return _ok(s, case, settings, notice="Pesan dicatat. Asisten AI untuk tahap ini belum tersedia.")
    try:
        provider = request.app.state.provider_factory()
    except (ProviderError, ValueError) as e:
        return _ok(s, case, settings, ai_error=f"Konfigurasi AI bermasalah: {e}")
    res = orchestrator.run_ai(s, case, msg, provider, get_config(), settings)
    if not res.ok:
        return _ok(s, case, settings, ai_error=res.error)
    notes = []
    if res.applied:
        notes.append(f"{len(res.applied)} isian dari AI masuk papan")
    if res.skipped:
        notes.append("dilewati: " + "; ".join(res.skipped))
    return _ok(s, case, settings, notice=" · ".join(notes) or None)


@router.post("/cases/{case_id}/messages", response_model=S.CaseResponse)
def post_message(request: Request, case_id: int, s: SessionDep, settings: SettingsDep,
                 text: Annotated[str, Form()] = "", files: list[UploadFile] | None = None):
    # Sengaja `def` (bukan async): panggilan AI bersifat blocking dan bisa lama. FastAPI menjalankan handler
    # sync di thread pool, jadi request lain tetap dilayani selama AI berpikir.
    case = load_case(s, case_id)
    limit = settings.max_upload_mb * 1024 * 1024 + 1
    uploads = [(f.filename, f.file.read(limit)) for f in files or [] if f.filename]
    msg = orchestrator.post_it_message(s, case, text, uploads, settings)  # DomainError → 400, tanpa efek
    return _run_ai(request, s, case, msg, settings)


@router.post("/cases/{case_id}/messages/{message_id}/retry", response_model=S.CaseResponse)
def retry_message(request: Request, case_id: int, message_id: int, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    msg = s.get(Message, message_id)
    if not msg or msg.case_id != case.id or msg.role != Actor.IT:
        raise HTTPException(404, "Pesan tidak ditemukan")
    return _run_ai(request, s, case, msg, settings)


# ---------- field ----------

class FieldValue(BaseModel):
    value: str


class FieldMark(BaseModel):
    status: Literal["unknown", "not_relevant"]
    reason: str = ""


@router.put("/cases/{case_id}/fields/{key}", response_model=S.CaseResponse)
def set_field(case_id: int, key: str, body: FieldValue, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    board.set_field_value(s, case, key, body.value, Actor.IT)
    return _ok(s, case, settings)


@router.post("/cases/{case_id}/fields/{key}/mark", response_model=S.CaseResponse)
def mark_field(case_id: int, key: str, body: FieldMark, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    board.mark_field(s, case, key, FieldStatus(body.status), body.reason, Actor.IT)
    return _ok(s, case, settings)


@router.delete("/cases/{case_id}/fields/{key}", response_model=S.CaseResponse)
def clear_field(case_id: int, key: str, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    board.clear_field(s, case, key, Actor.IT)
    return _ok(s, case, settings)


# ---------- hipotesis ----------

class HypothesisBody(BaseModel):
    statement: str
    rationale: str


class MoveBody(BaseModel):
    direction: Literal["up", "down"]


class StatusBody(BaseModel):
    status: Literal["open", "testing", "rejected", "proven"]
    evidence_note: str = ""


@router.post("/cases/{case_id}/hypotheses", response_model=S.CaseResponse)
def add_hypothesis(case_id: int, body: HypothesisBody, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    board.add_hypothesis(s, case, body.statement, body.rationale, Actor.IT)
    return _ok(s, case, settings)


@router.patch("/cases/{case_id}/hypotheses/{hyp_id}", response_model=S.CaseResponse)
def edit_hypothesis(case_id: int, hyp_id: int, body: HypothesisBody, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    board.edit_hypothesis(s, case, hyp_id, body.statement, body.rationale, Actor.IT)
    return _ok(s, case, settings)


@router.delete("/cases/{case_id}/hypotheses/{hyp_id}", response_model=S.CaseResponse)
def delete_hypothesis(case_id: int, hyp_id: int, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    board.delete_hypothesis(s, case, hyp_id, Actor.IT)
    return _ok(s, case, settings)


@router.post("/cases/{case_id}/hypotheses/{hyp_id}/move", response_model=S.CaseResponse)
def move_hypothesis(case_id: int, hyp_id: int, body: MoveBody, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    ids = [h.id for h in board.active_hypotheses(s, case)]
    if hyp_id in ids:
        i = ids.index(hyp_id)
        j = i - 1 if body.direction == "up" else i + 1
        if 0 <= j < len(ids):
            ids[i], ids[j] = ids[j], ids[i]
    board.reorder_hypotheses(s, case, ids, Actor.IT)
    return _ok(s, case, settings)


@router.post("/cases/{case_id}/hypotheses/{hyp_id}/status", response_model=S.CaseResponse)
def set_hypothesis_status(case_id: int, hyp_id: int, body: StatusBody, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    board.set_hypothesis_status(s, case, hyp_id, HypothesisStatus(body.status), Actor.IT, body.evidence_note)
    return _ok(s, case, settings, notice="Status hipotesis diubah.")


# ---------- uji ----------

class TestBody(BaseModel):
    step: str
    expected_result: str


@router.post("/cases/{case_id}/hypotheses/{hyp_id}/tests", response_model=S.CaseResponse)
def add_test(case_id: int, hyp_id: int, body: TestBody, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    board.add_test(s, case, hyp_id, body.step, body.expected_result, Actor.IT)
    return _ok(s, case, settings)


@router.post("/cases/{case_id}/tests/{test_id}/result", response_model=S.CaseResponse)
def record_test_result(case_id: int, test_id: int, s: SessionDep, settings: SettingsDep,
                       actual_output: Annotated[str, Form()] = "", outcome: Annotated[str, Form()] = "",
                       file: UploadFile | None = None):
    case = load_case(s, case_id)
    try:
        oc = TestOutcome(outcome)
    except ValueError:
        raise DomainError("Pilih hasil uji: mendukung, membantah, atau tidak meyakinkan")
    att = None
    try:
        if file and file.filename:
            data = file.file.read(settings.max_upload_mb * 1024 * 1024 + 1)
            att = att_mod.save_attachment(s, case, file.filename, data, settings)
        board.record_test_result(s, case, test_id, actual_output, oc, Actor.IT, att.id if att else None)
    except DomainError:
        if att is not None:  # jangan tinggalkan lampiran yatim bila pencatatan ditolak
            att_mod.delete_attachment(s, att, settings)
        raise
    return _ok(s, case, settings, notice="Hasil uji dicatat.")


# ---------- tahap ----------

class RevertBody(BaseModel):
    to_stage: str
    reason: str = ""


@router.post("/cases/{case_id}/advance", response_model=S.CaseResponse)
def advance(case_id: int, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    new = sm.advance(s, case, Actor.IT)
    return _ok(s, case, settings, notice=f"Pindah ke tahap {new.value}.")


@router.post("/cases/{case_id}/revert", response_model=S.CaseResponse)
def revert(case_id: int, body: RevertBody, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    try:
        target = Stage(body.to_stage)
    except ValueError:
        raise DomainError("Tahap tujuan tidak valid")
    sm.revert(s, case, target, body.reason, Actor.IT)
    return _ok(s, case, settings, notice=f"Kembali ke tahap {target.value}.")


class CloseBody(BaseModel):
    resolution: str
    reason: str = ""


class ReasonBody(BaseModel):
    reason: str = ""


@router.post("/cases/{case_id}/close", response_model=S.CaseResponse)
def close_case(case_id: int, body: CloseBody, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    sm.close_unresolved(s, case, body.resolution, body.reason, Actor.IT)
    return _ok(s, case, settings, notice=f"Kasus ditutup: {RESOLUTION_LABEL[case.resolution]}.")


@router.post("/cases/{case_id}/reopen", response_model=S.CaseResponse)
def reopen_case(case_id: int, body: ReasonBody, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    target = sm.reopen(s, case, body.reason, Actor.IT)
    return _ok(s, case, settings, notice=f"Kasus dibuka kembali di tahap {target.value}.")


# ---------- dokumentasi ----------

@router.post("/cases/{case_id}/doc", response_model=S.CaseResponse)
def generate_doc(request: Request, case_id: int, s: SessionDep, settings: SettingsDep):
    case = load_case(s, case_id)
    try:
        provider = request.app.state.provider_factory()
    except (ProviderError, ValueError) as e:
        raise DomainError(f"Konfigurasi AI bermasalah: {e}")
    res = workflow.generate_draft(s, case, provider, Actor.IT, settings=settings)
    return _ok(s, case, settings, notice=None if res.error else "Draf dokumentasi dibuat.", ai_error=res.error)


@router.get("/docs", response_model=S.DocList)
def list_docs(s: SessionDep, status: str = ""):
    rows = s.exec(select(KBDocument, Case).join(Case, Case.id == KBDocument.case_id)
                  .order_by(KBDocument.updated_at.desc())).all()
    counts = {"all": len(rows)} | {st.value: sum(d.status == st for d, _ in rows) for st in DocStatus}
    items = [S.DocSummary(id=d.id, case_id=c.id, title=(d.sections or {}).get("judul") or c.title,
                          status=d.status.value, reviewer_name=d.reviewer_name, exported_path=d.exported_path,
                          updated_at=d.updated_at)
             for d, c in rows if status not in counts or status == "all" or d.status.value == status]
    return S.DocList(items=items, counts=counts)


def _doc(s: Session, doc_id: int) -> KBDocument:
    doc = s.get(KBDocument, doc_id)
    if not doc:
        raise HTTPException(404, "Dokumen tidak ditemukan")
    return doc


class SectionsBody(BaseModel):
    sections: dict[str, str]


class ReviewBody(BaseModel):
    reviewer_name: str = ""
    reason: str = ""
    sections: dict[str, str] | None = None  # simpan perubahan terakhir sebelum aksi


@router.get("/docs/{doc_id}", response_model=S.DocView)
def get_doc(doc_id: int, s: SessionDep):
    return doc_view(s, _doc(s, doc_id))


@router.put("/docs/{doc_id}", response_model=S.DocView)
def save_doc(doc_id: int, body: SectionsBody, s: SessionDep):
    doc = _doc(s, doc_id)
    workflow.save_sections(s, doc, body.sections, Actor.IT)
    return doc_view(s, doc)


@router.post("/docs/{doc_id}/{action}", response_model=S.DocView)
def doc_action(doc_id: int, action: Literal["submit", "approve", "revision", "reject"], body: ReviewBody,
               s: SessionDep, settings: SettingsDep):
    doc = _doc(s, doc_id)
    if body.sections and doc.status in workflow.EDITABLE:
        workflow.save_sections(s, doc, body.sections, Actor.IT)
    if action == "submit":
        workflow.submit_for_review(s, doc, Actor.IT)
    elif action == "approve":
        workflow.approve(s, doc, body.reviewer_name, Actor.IT, settings=settings)
    elif action == "revision":
        workflow.request_revision(s, doc, body.reviewer_name, body.reason, Actor.IT)
    else:
        workflow.reject(s, doc, body.reviewer_name, body.reason, Actor.IT)
    return doc_view(s, doc)


# ---------- ringkasan ----------

@router.get("/metrics")
def metrics(s: SessionDep, days: int | None = None):
    data = summary(s, days if days in (7, 30, 90) else None)
    data["per_case"] = [m.as_dict() for m in data["per_case"]]
    data["stage_labels"] = _stage_labels()
    return data


@router.get("/nav")
def nav_counts(s: SessionDep):
    """Badge di sidebar."""
    rows = s.exec(select(KBDocument.status)).all()
    open_cases = s.exec(select(Case.id).where(Case.status == CaseStatus.OPEN)).all()
    return {"docs_in_review": sum(r == DocStatus.IN_REVIEW for r in rows), "open_cases": len(open_cases)}
