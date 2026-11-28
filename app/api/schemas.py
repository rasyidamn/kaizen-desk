"""Bentuk respons API JSON untuk frontend React. Hanya tampilan; aturan tetap di app/domain."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel


class StageView(BaseModel):
    key: str
    label: str
    state: str  # done | active | pending | skipped
    visits: int  # berapa kali tahap ini dimasuki (>1 = pernah kembali)


class GateView(BaseModel):
    ok: bool
    unmet: list[str]


class FieldView(BaseModel):
    key: str
    label: str
    description: str
    required: bool
    choices: list[str] | None
    ai_writable: bool
    status: str  # empty | filled | unknown | not_relevant
    value: str | None
    reason: str | None
    source: str | None
    satisfied: bool


class FieldGroupView(BaseModel):
    stage: str
    label: str
    fields: list[FieldView]
    required_total: int
    required_done: int


class TestView(BaseModel):
    id: int
    step: str
    expected_result: str
    actual_output: str | None
    attachment_id: int | None
    outcome: str
    source: str
    created_at: datetime


class HypothesisView(BaseModel):
    id: int
    priority: int
    statement: str
    rationale: str
    status: str
    evidence_note: str | None
    source: str
    tests: list[TestView]


class AttachmentView(BaseModel):
    id: int
    message_id: int | None
    original_name: str
    mime: str
    size: int
    is_image: bool
    created_at: datetime


class MessageView(BaseModel):
    id: int
    role: str  # it | ai
    stage: str
    content: str
    ai_payload: dict[str, Any] | None
    attachments: list[AttachmentView]
    created_at: datetime


class TimelineView(BaseModel):
    id: int
    ts: datetime
    kind: str
    summary: str
    actor: str


class DocBrief(BaseModel):
    id: int
    status: str


class Capabilities(BaseModel):
    editable: bool  # kasus masih berjalan
    can_edit_hyps: bool  # tahap HIPOTESIS
    is_uji: bool  # tahap UJI (catat hasil, ubah status)
    ai_enabled: bool  # tahap ini punya asisten AI
    can_generate_doc: bool
    can_close: bool  # tutup tanpa solusi (DATA–VERIFIKASI)
    can_reopen: bool  # kasus ditutup tanpa solusi


class CaseSummary(BaseModel):
    id: int
    code: str  # kode kasus yang ditampilkan ke user, mis. KS-0003 (id internal tidak ditampilkan)
    title: str
    ticket_no: str | None
    stage: str
    stage_label: str
    stage_index: int
    status: str
    created_at: datetime
    closed_at: datetime | None
    last_activity: datetime | None
    reporter_name: str | None
    reporter_contact: str | None
    hostname: str | None
    department: str | None
    priority: str  # low | medium | high | critical
    resolution: str | None  # solved | duplicate | self_resolved | invalid | cancelled (kasus tertutup)


class CaseDetail(CaseSummary):
    stages: list[StageView]
    gate: GateView
    reverts: list[str]
    close_reason: str | None  # keterangan "tutup tanpa solusi" terakhir
    suggest_advance: bool
    retry_message_id: int | None
    field_groups: list[FieldGroupView]
    hypotheses: list[HypothesisView]
    messages: list[MessageView]
    attachments: list[AttachmentView]
    timeline: list[TimelineView]
    doc: DocBrief | None
    capabilities: Capabilities
    max_upload_mb: int
    allowed_extensions: list[str]


class CaseResponse(BaseModel):
    """Semua mutasi kasus mengembalikan papan terbaru + catatan opsional."""
    case: CaseDetail
    notice: str | None = None
    ai_error: str | None = None  # pesan IT tersimpan, tapi AI gagal (state tidak berubah)


class CaseInfo(BaseModel):
    """Detail kasus yang bisa diisi saat membuat dan diedit IT (PATCH)."""
    title: str
    ticket_no: str | None = None
    reporter_name: str | None = None
    reporter_contact: str | None = None
    hostname: str | None = None
    department: str | None = None
    priority: str = "medium"


class SimilarCase(BaseModel):
    """Kasus tertutup yang mirip. Tanpa skor angka di UI; urutan = paling mirip dulu."""
    id: int
    code: str
    title: str
    resolution: str
    closed_at: datetime | None
    matched: list[str]  # kata/kode yang sama dengan kasus ini
    root_cause: str | None
    solution: str | None
    note: str | None  # keterangan penutupan (duplikat / hilang sendiri)
    doc_id: int | None  # artikel KB disetujui


class Option(BaseModel):
    value: str
    label: str


class Options(BaseModel):
    departments: list[str]
    resolutions: list[Option]  # alasan "tutup tanpa solusi" (tanpa `solved`)


class CaseList(BaseModel):
    items: list[CaseSummary]
    counts: dict[str, int]  # all | open | closed


class SectionDef(BaseModel):
    key: str
    label: str
    owner: str  # board | ai
    rows: int
    required: bool


class DocView(BaseModel):
    id: int
    case_id: int
    case_title: str
    status: str
    sections: dict[str, Any]
    section_defs: list[SectionDef]
    editable: bool
    reviewer_name: str | None
    review_note: str | None
    exported_path: str | None
    markdown: str
    updated_at: datetime


class DocSummary(BaseModel):
    id: int
    case_id: int
    title: str
    status: str
    reviewer_name: str | None
    exported_path: str | None
    updated_at: datetime


class DocList(BaseModel):
    items: list[DocSummary]
    counts: dict[str, int]
