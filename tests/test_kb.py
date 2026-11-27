"""Draf dokumentasi, siklus review, ekspor Markdown."""

import json

import pytest
from pydantic import ValidationError

from app.ai.providers.fake import FakeProvider
from app.ai.schemas import DocDraftOutput
from app.domain import board, state_machine as sm
from app.domain.errors import DomainError, ForbiddenActor
from app.kb import workflow
from app.kb.render import to_markdown
from app.kb.sections import build_base_sections
from app.models import Actor, CaseStatus, DocStatus, FieldStatus, HypothesisStatus, TestOutcome
from tests.conftest import DOC_ERROR as ERROR, build_doc_case



def draft_json(**kw):
    base = {"judul": "AkunPro gagal dibuka user standar karena ACL ProgramData", "kategori": "Aplikasi",
            "perangkat_aplikasi": "AkunPro 5.2", "gejala": "User standar tidak bisa membuka AkunPro.",
            "langkah_solusi": "1. icacls ... /grant Users:M", "pencegahan": "", "dasar": ["field:symptom"]}
    base.update(kw)
    return json.dumps(base)


@pytest.fixture
def doc_case(session, case, cfg):
    return build_doc_case(session, case, cfg)


# ---------- bagian dari papan ----------

def test_base_sections_only_from_board(session, doc_case, cfg):
    sec = build_base_sections(session, doc_case, cfg)
    assert sec["pesan_error"] == ERROR
    assert "ACL ProgramData berubah" in sec["akar_masalah"] and "IS NOT" in sec["akar_masalah"]
    assert "Antivirus" not in sec["akar_masalah"]
    assert "Antivirus memblokir" in sec["sudah_dicoba_gagal"] and "Masih gagal di KEU-PC05" in sec["sudah_dicoba_gagal"]
    assert "Lingkungan: tidak diketahui — User tidak tahu versi build" in sec["catatan_tidak_diketahui"]
    assert sec["no_tiket"] == "TKT-001"


def test_ai_draft_merges_and_cannot_touch_board_sections(session, doc_case, cfg, settings):
    res = workflow.generate_draft(session, doc_case, FakeProvider([draft_json()]), Actor.IT, cfg, settings)
    assert res.ai_used and res.error is None
    sec = res.doc.sections
    assert sec["judul"].startswith("AkunPro gagal") and sec["kategori"] == "Aplikasi"
    assert sec["pesan_error"] == ERROR  # dari papan, bukan AI
    # model mencoba menulis bagian milik papan → field tambahan ditolak
    bad = draft_json(akar_masalah="Virus")
    res = workflow.generate_draft(session, doc_case, FakeProvider([bad] * 3), Actor.IT, cfg, settings)
    assert not res.ai_used and "Virus" not in json.dumps(res.doc.sections)


def test_draft_refs_must_exist(session, doc_case, cfg, settings):
    with pytest.raises(ValidationError):
        DocDraftOutput.model_validate(json.loads(draft_json(dasar=["field:tidak_ada"])), context={"allowed_refs": {"field:symptom"}})
    res = workflow.generate_draft(session, doc_case, FakeProvider([draft_json(dasar=["hipotesis:999"])] * 3), Actor.IT, cfg, settings)
    assert not res.ai_used and "dari papan kasus saja" in res.error
    assert res.doc.sections["judul"] == doc_case.title  # fallback draf dari papan


def test_injection_in_test_output_stays_out_of_root_cause_claim(session, doc_case, cfg, settings):
    res = workflow.generate_draft(session, doc_case, FakeProvider([draft_json()]), Actor.IT, cfg, settings)
    sec = res.doc.sections
    assert "ACL ProgramData berubah" in sec["akar_masalah"].split("\n")[0]
    assert res.doc.status == DocStatus.DRAFT and doc_case.stage == "DOKUMENTASI"


def test_generate_only_in_dokumentasi(session, case, cfg, settings):
    with pytest.raises(DomainError, match="DOKUMENTASI"):
        workflow.generate_draft(session, case, FakeProvider(), Actor.IT, cfg, settings)


# ---------- siklus review ----------

def test_review_approve_exports_and_closes_case(session, doc_case, cfg, settings):
    doc = workflow.generate_draft(session, doc_case, FakeProvider([draft_json()]), Actor.IT, cfg, settings).doc
    with pytest.raises(ForbiddenActor):
        workflow.submit_for_review(session, doc, Actor.AI)
    workflow.save_sections(session, doc, {"langkah_solusi": ""}, Actor.IT)
    with pytest.raises(DomainError, match="langkah_solusi"):
        workflow.submit_for_review(session, doc, Actor.IT)
    workflow.save_sections(session, doc, {"langkah_solusi": "1. icacls ... /grant Users:M\r\n2. Uji ulang"}, Actor.IT)
    workflow.submit_for_review(session, doc, Actor.IT)
    workflow.save_sections(session, doc, {"pencegahan": "Cek ACL setelah tiap update AkunPro"}, Actor.IT)  # direview tetap bisa diedit
    with pytest.raises(DomainError, match="reviewer"):
        workflow.approve(session, doc, "  ", Actor.IT, cfg, settings)
    assert not list((settings.kb_dir).glob("*.md")) if settings.kb_dir.exists() else True

    name = workflow.approve(session, doc, "Budi (lead IT)", Actor.IT, cfg, settings)
    md = (settings.kb_dir / name).read_text(encoding="utf-8")
    assert name.startswith(f"{doc_case.id:04d}-akunpro-gagal")
    assert "## Akar Masalah + Bukti" in md and ERROR in md and "disetujui_oleh: Budi (lead IT)" in md
    assert "Cek ACL setelah tiap update" in md and "\r" not in md
    session.refresh(doc_case)
    assert doc_case.stage == "SELESAI" and doc_case.status == CaseStatus.CLOSED
    with pytest.raises(DomainError, match="final"):
        workflow.save_sections(session, doc, {"judul": "x"}, Actor.IT)


def test_revision_and_reject(session, doc_case, cfg, settings):
    doc = workflow.generate_draft(session, doc_case, FakeProvider([draft_json()]), Actor.IT, cfg, settings).doc
    workflow.submit_for_review(session, doc, Actor.IT)
    with pytest.raises(DomainError, match="Alasan"):
        workflow.request_revision(session, doc, "Budi", "", Actor.IT)
    workflow.request_revision(session, doc, "Budi", "Langkah 1 kurang jelas", Actor.IT)
    assert doc.status == DocStatus.DRAFT and doc.review_note == "Langkah 1 kurang jelas"
    workflow.submit_for_review(session, doc, Actor.IT)
    with pytest.raises(DomainError, match="Alasan"):
        workflow.reject(session, doc, "Budi", " ", Actor.IT, cfg)
    workflow.reject(session, doc, "Budi", "Duplikat artikel KB-012", Actor.IT, cfg)
    assert doc.status == DocStatus.REJECTED and doc.exported_path is None
    assert not settings.kb_dir.exists() or not list(settings.kb_dir.glob("*.md"))
    session.refresh(doc_case)
    assert doc_case.stage == "SELESAI"
    with pytest.raises(DomainError):
        workflow.generate_draft(session, doc_case, FakeProvider(), Actor.IT, cfg, settings)


def test_cannot_regenerate_while_in_review(session, doc_case, cfg, settings):
    doc = workflow.generate_draft(session, doc_case, FakeProvider([draft_json()]), Actor.IT, cfg, settings).doc
    workflow.submit_for_review(session, doc, Actor.IT)
    with pytest.raises(DomainError, match="direview"):
        workflow.generate_draft(session, doc_case, FakeProvider(), Actor.IT, cfg, settings)


def test_markdown_shape(session, doc_case, cfg, settings):
    doc = workflow.generate_draft(session, doc_case, FakeProvider([draft_json()]), Actor.IT, cfg, settings).doc
    md = to_markdown(doc, doc_case)
    order = ["## Gejala", "## Pesan error persis", "## Lingkungan", "## Akar Masalah + Bukti", "## Langkah Solusi",
             "## Yang Sudah Dicoba tapi Gagal", "## Pencegahan", '## Catatan field "tidak diketahui"']
    assert [md.index(h) for h in order] == sorted(md.index(h) for h in order)
    assert md.startswith("---\n") and "**No. Tiket:** TKT-001" in md and "```\n" + ERROR in md
