"""Siklus dokumen KB: draf → direview → disetujui / ditolak (atau kembali ke draf untuk revisi).

Hanya IT yang menjalankan transisi. Setujui/Tolak menutup kasus lewat state_machine.advance (aktor IT).
"""

import hashlib
import json
from dataclasses import dataclass

from sqlmodel import Session, select

from app.ai.orchestrator import _make_logger
from app.ai.prompting import build_doc_prompt
from app.ai.providers.base import Provider
from app.ai.schemas import DocDraftOutput
from app.ai.structured import AIOutputError, call_structured
from app.domain import board, state_machine as sm
from app.domain.errors import DomainError, ForbiddenActor
from app.domain.stages import Stage, StagesConfig, get_config
from app.kb.render import export_markdown
from app.kb.sections import BOARD_OWNED, REQUIRED_FOR_REVIEW, SECTION_KEYS, allowed_refs, build_base_sections
from app.models import Actor, Case, DocStatus, KBDocument, utcnow
from app.settings import Settings, get_settings

EDITABLE = (DocStatus.DRAFT, DocStatus.IN_REVIEW)


@dataclass
class DraftResult:
    doc: KBDocument
    ai_used: bool
    error: str | None = None


def _require_it(actor: Actor) -> None:
    if actor != Actor.IT:
        raise ForbiddenActor("Hanya IT yang boleh mengelola dokumen")


def current_doc(s: Session, case: Case) -> KBDocument | None:
    return s.exec(select(KBDocument).where(KBDocument.case_id == case.id).order_by(KBDocument.id.desc())).first()


def generate_draft(s: Session, case: Case, provider: Provider, actor: Actor,
                   cfg: StagesConfig | None = None, settings: Settings | None = None) -> DraftResult:
    """Buat/ganti draf. Bagian faktual dari papan; bagian lain dirapikan AI. AI gagal → draf dari papan saja."""
    _require_it(actor)
    cfg, settings = cfg or get_config(), settings or get_settings()
    if Stage(case.stage) != Stage.DOKUMENTASI:
        raise DomainError("Draf dokumentasi hanya bisa dibuat di tahap DOKUMENTASI")
    doc = current_doc(s, case)
    if doc and doc.status != DocStatus.DRAFT:
        raise DomainError("Dokumen sedang direview atau sudah final; draf tidak bisa dibuat ulang")

    sections = build_base_sections(s, case, cfg)
    error, ai_used = None, False
    prompt = build_doc_prompt(s, case, DocDraftOutput, cfg, settings)
    digest = hashlib.sha256(json.dumps([m.content for m in prompt.messages]).encode()).hexdigest()[:16]
    try:
        res = call_structured(provider, prompt.messages, DocDraftOutput, None,
                              context={"allowed_refs": allowed_refs(s, case, cfg)},
                              max_retries=settings.ai_max_retries, on_attempt=_make_logger(s, case, digest, settings))
        out: DocDraftOutput = res.data  # type: ignore[assignment]
        for key in ("judul", "kategori", "perangkat_aplikasi", "gejala", "langkah_solusi", "pencegahan"):
            sections[key] = getattr(out, key)
        sections["_dasar"] = ", ".join(out.dasar)
        ai_used = True
    except AIOutputError as e:
        error = f"AI gagal membuat draf ({e}). Draf dibuat dari papan kasus saja."
        board.log_event(s, case, "ai_error", "AI gagal membuat draf dokumentasi", Actor.SYSTEM, {"error": str(e)[:500]})

    if doc is None:
        doc = KBDocument(case_id=case.id)
    doc.sections, doc.status, doc.updated_at, doc.review_note = sections, DocStatus.DRAFT, utcnow(), None
    s.add(doc)
    board.log_event(s, case, "doc", "Draf dokumentasi dibuat" + (" (AI)" if ai_used else " (dari papan)"), actor)
    s.commit()
    s.refresh(doc)
    return DraftResult(doc, ai_used, error)


def save_sections(s: Session, doc: KBDocument, values: dict[str, str], actor: Actor) -> None:
    _require_it(actor)
    if doc.status not in EDITABLE:
        raise DomainError("Dokumen final tidak bisa diedit")
    sections = dict(doc.sections)
    for k in SECTION_KEYS:
        if k in values:
            sections[k] = (values[k] or "").replace("\r\n", "\n").strip()
    doc.sections, doc.updated_at = sections, utcnow()
    s.add(doc)
    s.commit()


def _case(s: Session, doc: KBDocument) -> Case:
    return s.get(Case, doc.case_id)


def submit_for_review(s: Session, doc: KBDocument, actor: Actor) -> None:
    _require_it(actor)
    if doc.status != DocStatus.DRAFT:
        raise DomainError("Hanya draf yang bisa dikirim untuk review")
    missing = [k for k in REQUIRED_FOR_REVIEW if not (doc.sections.get(k) or "").strip()
               or doc.sections.get(k, "").startswith("(belum ada")]
    if missing:
        raise DomainError(f"Bagian wajib masih kosong: {', '.join(missing)}")
    doc.status, doc.updated_at = DocStatus.IN_REVIEW, utcnow()
    s.add(doc)
    board.log_event(s, _case(s, doc), "doc", "Dokumen dikirim untuk review", actor)
    s.commit()


def _reviewer(name: str) -> str:
    name = (name or "").strip()
    if not name:
        raise DomainError("Nama reviewer wajib diisi")
    return name[:100]


def approve(s: Session, doc: KBDocument, reviewer_name: str, actor: Actor,
            cfg: StagesConfig | None = None, settings: Settings | None = None) -> str:
    """Setujui → ekspor Markdown ke kb/ → kasus SELESAI. Return path file."""
    _require_it(actor)
    if doc.status != DocStatus.IN_REVIEW:
        raise DomainError("Hanya dokumen yang sedang direview yang bisa disetujui")
    doc.reviewer_name = _reviewer(reviewer_name)
    case = _case(s, doc)
    doc.status, doc.updated_at = DocStatus.APPROVED, utcnow()
    path = export_markdown(doc, case, settings or get_settings())
    doc.exported_path = path
    s.add(doc)
    board.log_event(s, case, "doc", f"Dokumen disetujui oleh {doc.reviewer_name}", actor, {"path": path})
    s.commit()
    sm.advance(s, case, actor, cfg)
    return path


def request_revision(s: Session, doc: KBDocument, reviewer_name: str, reason: str, actor: Actor) -> None:
    _require_it(actor)
    if doc.status != DocStatus.IN_REVIEW:
        raise DomainError("Hanya dokumen yang sedang direview yang bisa diminta revisi")
    reason = (reason or "").strip()
    if not reason:
        raise DomainError("Alasan revisi wajib diisi")
    doc.reviewer_name = _reviewer(reviewer_name)
    doc.status, doc.review_note, doc.updated_at = DocStatus.DRAFT, reason, utcnow()
    s.add(doc)
    board.log_event(s, _case(s, doc), "doc", f"Revisi diminta oleh {doc.reviewer_name}", actor, {"reason": reason})
    s.commit()


def reject(s: Session, doc: KBDocument, reviewer_name: str, reason: str, actor: Actor,
           cfg: StagesConfig | None = None) -> None:
    """Tolak → tidak diekspor; kasus SELESAI tanpa artikel."""
    _require_it(actor)
    if doc.status != DocStatus.IN_REVIEW:
        raise DomainError("Hanya dokumen yang sedang direview yang bisa ditolak")
    reason = (reason or "").strip()
    if not reason:
        raise DomainError("Alasan penolakan wajib diisi")
    doc.reviewer_name = _reviewer(reviewer_name)
    case = _case(s, doc)
    doc.status, doc.review_note, doc.updated_at = DocStatus.REJECTED, reason, utcnow()
    s.add(doc)
    board.log_event(s, case, "doc", f"Dokumen ditolak oleh {doc.reviewer_name}", actor, {"reason": reason})
    s.commit()
    sm.advance(s, case, actor, cfg)


__all__ = ["BOARD_OWNED", "approve", "current_doc", "generate_draft", "reject", "request_revision",
           "save_sections", "submit_for_review"]
