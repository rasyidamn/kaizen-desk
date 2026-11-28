"""Tabel database. Kolom *_by / actor_user_id nullable disiapkan untuk login nanti."""

from datetime import UTC, datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import JSON, Column, UniqueConstraint
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(UTC)


class Actor(StrEnum):
    IT = "it"
    AI = "ai"
    SYSTEM = "system"


class CaseStatus(StrEnum):
    OPEN = "open"
    CLOSED = "closed"


class CasePriority(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class CaseResolution(StrEnum):
    """Cara kasus ditutup. `solved` = lewat alur lengkap; lainnya = ditutup tanpa solusi (bisa dibuka kembali)."""
    SOLVED = "solved"
    DUPLICATE = "duplicate"
    SELF_RESOLVED = "self_resolved"
    INVALID = "invalid"
    CANCELLED = "cancelled"


RESOLUTION_LABEL = {
    CaseResolution.SOLVED: "Terselesaikan",
    CaseResolution.DUPLICATE: "Duplikat",
    CaseResolution.SELF_RESOLVED: "Hilang sendiri",
    CaseResolution.INVALID: "Bukan masalah / salah lapor",
    CaseResolution.CANCELLED: "Dibatalkan pelapor",
}


class FieldStatus(StrEnum):
    EMPTY = "empty"
    FILLED = "filled"
    UNKNOWN = "unknown"
    NOT_RELEVANT = "not_relevant"


class HypothesisStatus(StrEnum):
    OPEN = "open"
    TESTING = "testing"
    REJECTED = "rejected"
    PROVEN = "proven"


class TestOutcome(StrEnum):
    __test__ = False  # bukan test class untuk pytest
    PENDING = "pending"
    SUPPORTS = "supports"
    REFUTES = "refutes"
    INCONCLUSIVE = "inconclusive"


class DocStatus(StrEnum):
    DRAFT = "draft"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    REJECTED = "rejected"


class Case(SQLModel, table=True):
    __tablename__ = "cases"
    id: int | None = Field(default=None, primary_key=True)
    title: str
    ticket_no: str | None = None
    stage: str = "DATA"
    status: CaseStatus = CaseStatus.OPEN
    created_at: datetime = Field(default_factory=utcnow)
    closed_at: datetime | None = None
    created_by: int | None = None
    # Metadata administrasi (data pribadi): tidak dikirim ke AI dan tidak masuk artikel KB.
    reporter_name: str | None = None
    reporter_contact: str | None = None
    hostname: str | None = None
    department: str | None = None  # salah satu nilai config/departments.yaml
    priority: CasePriority = CasePriority.MEDIUM
    resolution: CaseResolution | None = None  # terisi saat kasus ditutup


class CaseField(SQLModel, table=True):
    __tablename__ = "case_fields"
    __table_args__ = (UniqueConstraint("case_id", "key"),)
    id: int | None = Field(default=None, primary_key=True)
    case_id: int = Field(foreign_key="cases.id", index=True)
    stage: str
    key: str
    value: str | None = None
    status: FieldStatus = FieldStatus.EMPTY
    reason: str | None = None
    source: Actor | None = None
    updated_at: datetime = Field(default_factory=utcnow)
    updated_by: int | None = None


class Hypothesis(SQLModel, table=True):
    __tablename__ = "hypotheses"
    id: int | None = Field(default=None, primary_key=True)
    case_id: int = Field(foreign_key="cases.id", index=True)
    priority: int
    statement: str
    rationale: str
    status: HypothesisStatus = HypothesisStatus.OPEN
    evidence_note: str | None = None
    source: Actor = Actor.IT
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class HypothesisTest(SQLModel, table=True):
    __tablename__ = "hypothesis_tests"
    id: int | None = Field(default=None, primary_key=True)
    hypothesis_id: int = Field(foreign_key="hypotheses.id", index=True)
    step: str
    expected_result: str
    actual_output: str | None = None
    attachment_id: int | None = Field(default=None, foreign_key="attachments.id")
    outcome: TestOutcome = TestOutcome.PENDING
    source: Actor = Actor.IT
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class Message(SQLModel, table=True):
    __tablename__ = "messages"
    id: int | None = Field(default=None, primary_key=True)
    case_id: int = Field(foreign_key="cases.id", index=True)
    stage: str
    role: Actor
    content: str
    ai_payload: dict[str, Any] | None = Field(default=None, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)
    created_by: int | None = None


class Attachment(SQLModel, table=True):
    __tablename__ = "attachments"
    id: int | None = Field(default=None, primary_key=True)
    case_id: int = Field(foreign_key="cases.id", index=True)
    message_id: int | None = Field(default=None, foreign_key="messages.id")
    original_name: str
    stored_path: str
    mime: str
    size: int
    sha256: str
    created_at: datetime = Field(default_factory=utcnow)
    created_by: int | None = None


class TimelineEvent(SQLModel, table=True):
    __tablename__ = "timeline_events"
    id: int | None = Field(default=None, primary_key=True)
    case_id: int = Field(foreign_key="cases.id", index=True)
    ts: datetime = Field(default_factory=utcnow)
    kind: str  # field | hypothesis | test | stage | note | ai_error
    summary: str
    payload: dict[str, Any] | None = Field(default=None, sa_column=Column(JSON))
    actor: Actor
    actor_user_id: int | None = None


class StageTransition(SQLModel, table=True):
    __tablename__ = "stage_transitions"
    id: int | None = Field(default=None, primary_key=True)
    case_id: int = Field(foreign_key="cases.id", index=True)
    from_stage: str
    to_stage: str
    direction: str  # forward | back | close (tutup tanpa solusi) | reopen
    reason: str | None = None
    at: datetime = Field(default_factory=utcnow)
    actor_user_id: int | None = None


class AICallLog(SQLModel, table=True):
    __tablename__ = "ai_call_logs"
    id: int | None = Field(default=None, primary_key=True)
    case_id: int | None = Field(default=None, foreign_key="cases.id", index=True)
    stage: str
    attempt: int
    request_digest: str
    raw_response: str
    validation_error: str | None = None
    ok: bool
    created_at: datetime = Field(default_factory=utcnow)


class KBDocument(SQLModel, table=True):
    __tablename__ = "kb_documents"
    id: int | None = Field(default=None, primary_key=True)
    case_id: int = Field(foreign_key="cases.id", index=True)
    status: DocStatus = DocStatus.DRAFT
    sections: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    review_note: str | None = None  # alasan "minta revisi" / "tolak" terakhir
    reviewer_name: str | None = None  # wajib saat setujui/tolak; diganti user_id setelah ada login
    exported_path: str | None = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    reviewed_by: int | None = None
