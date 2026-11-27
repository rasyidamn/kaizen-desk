"""Skema output AI per tahap. Tidak ada field untuk status hipotesis atau pindah tahap:
AI secara struktural tidak bisa meminta perubahan itu (extra="forbid")."""

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator, model_validator

_PROB_WORDS = r"(probabilitas|kemungkinan|peluang|keyakinan|yakin|confidence|likelihood|probability|chance)"
_PROB_NUM = r"(\d+([.,]\d+)?\s*(%|persen)|0[.,]\d+|\d+\s*/\s*(10|100)\b)"
_PROB_RE = re.compile(
    rf"{_PROB_WORDS}\W{{0,3}}(\w+\W{{1,3}}){{0,2}}{_PROB_NUM}|{_PROB_NUM}\W{{0,3}}(\w+\W{{1,3}}){{0,1}}{_PROB_WORDS}",
    re.IGNORECASE,
)


def reject_probability(text: str) -> str:
    """Tolak angka probabilitas buatan ('kemungkinan 70%', '0.6 probabilitas').
    Angka fakta seperti 'disk 95% penuh' tetap boleh."""
    if _PROB_RE.search(text or ""):
        raise ValueError("jangan memakai persentase/angka probabilitas; urutkan dengan prioritas 1, 2, 3 saja")
    return text


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ExtractedField(_Strict):
    key: str
    value: str = Field(min_length=1, max_length=2000)

    @field_validator("key")
    @classmethod
    def _known_key(cls, v: str, info: ValidationInfo) -> str:
        allowed = (info.context or {}).get("allowed_field_keys")
        if allowed is not None and v not in allowed:
            raise ValueError(f"key '{v}' tidak dikenal; pilihan: {sorted(allowed)}")
        return v


class StageOutput(_Strict):
    reply: str = Field(min_length=1, max_length=4000, description="Balasan singkat untuk IT, bahasa Indonesia")
    extracted_fields: list[ExtractedField] = Field(default_factory=list, max_length=20)
    questions: list[str] = Field(default_factory=list, max_length=5)
    suggest_advance: bool = False

    @field_validator("reply")
    @classmethod
    def _no_prob_reply(cls, v: str) -> str:
        return reject_probability(v)


class DataOutput(StageOutput):
    """Tahap DATA: ekstrak field dari pesan IT dan tanyakan yang masih kosong."""


class HypothesisProposal(_Strict):
    priority: int = Field(ge=1, le=3)
    statement: str = Field(min_length=5, max_length=500)
    rationale: str = Field(min_length=5, max_length=500, description="Satu kalimat alasan")

    @field_validator("statement", "rationale")
    @classmethod
    def _no_prob(cls, v: str) -> str:
        return reject_probability(v)


class HypothesisOutput(StageOutput):
    """Tahap HIPOTESIS: usulkan 2–3 hipotesis berprioritas (kosong bila papan sudah penuh)."""

    hypotheses: list[HypothesisProposal] = Field(default_factory=list, max_length=3)

    @model_validator(mode="after")
    def _priorities(self) -> "HypothesisOutput":
        prios = sorted(h.priority for h in self.hypotheses)
        if prios != list(range(1, len(prios) + 1)):
            raise ValueError("priority hipotesis harus unik dan berurutan 1..n")
        return self


# ---------- fase 2: UJI, SOLUSI, VERIFIKASI ----------

class TestProposal(_Strict):
    __test__ = False  # bukan test class untuk pytest
    hypothesis_priority: int = Field(ge=1, le=3)
    step: str = Field(min_length=3, max_length=1500, description="Langkah/perintah yang disarankan; IT yang menjalankan")
    expected_result: str = Field(min_length=3, max_length=800, description="Jika benar: … / Jika salah: …")
    changes_system: bool = False

    @field_validator("step", "expected_result")
    @classmethod
    def _no_prob(cls, v: str) -> str:
        return reject_probability(v)


class TestAssessment(_Strict):
    __test__ = False
    hypothesis_priority: int = Field(ge=1, le=3)
    assessment: Literal["mendukung", "membantah", "tidak_meyakinkan"]
    reason: str = Field(min_length=3, max_length=600)

    @field_validator("reason")
    @classmethod
    def _no_prob(cls, v: str) -> str:
        return reject_probability(v)


class TestOutput(StageOutput):
    """Tahap UJI: usul satu uji per hipotesis; nilai output yang ditempel IT (saran saja)."""

    __test__ = False
    proposed_tests: list[TestProposal] = Field(default_factory=list, max_length=3)
    test_assessments: list[TestAssessment] = Field(default_factory=list, max_length=3)


class SolutionStep(_Strict):
    step: str = Field(min_length=3, max_length=1000)
    rollback: str = Field(default="", max_length=600)


class SolutionOutput(StageOutput):
    """Tahap SOLUSI: usulan langkah perbaikan (tampilan saja) + ekstraksi apa yang sudah diterapkan."""

    proposed_steps: list[SolutionStep] = Field(default_factory=list, max_length=10)


class VerificationOutput(StageOutput):
    """Tahap VERIFIKASI: checklist cara memastikan masalah benar-benar hilang (tampilan saja)."""

    checklist: list[str] = Field(default_factory=list, max_length=8)


# ---------- DOKUMENTASI ----------

KB_CATEGORIES = ("Aplikasi", "Jaringan", "Printer", "Akun/Active Directory", "File share", "Hardware",
                 "OS/Windows Update", "Email", "Keamanan", "Lainnya")


class DocDraftOutput(_Strict):
    """Bagian artikel yang boleh dirapikan AI. Bagian faktual (pesan error, akar masalah, bukti, yang gagal,
    catatan tidak diketahui, tiket) diisi kode langsung dari papan kasus dan tidak ada di skema ini."""

    judul: str = Field(min_length=5, max_length=150)
    kategori: Literal[KB_CATEGORIES]  # type: ignore[valid-type]
    perangkat_aplikasi: str = Field(default="", max_length=300)
    gejala: str = Field(min_length=5, max_length=3000)
    langkah_solusi: str = Field(min_length=5, max_length=5000)
    pencegahan: str = Field(default="", max_length=2000)
    dasar: list[str] = Field(min_length=1, max_length=30,
                             description="Rujukan ke papan kasus yang dipakai, format 'field:<key>' atau 'hipotesis:<id>'")

    @field_validator("judul", "perangkat_aplikasi", "gejala", "langkah_solusi", "pencegahan")
    @classmethod
    def _no_prob(cls, v: str) -> str:
        return reject_probability(v)

    @field_validator("dasar")
    @classmethod
    def _refs_exist(cls, v: list[str], info: ValidationInfo) -> list[str]:
        allowed = (info.context or {}).get("allowed_refs")
        if allowed is not None:
            bad = [r for r in v if r not in allowed]
            if bad:
                raise ValueError(f"rujukan tidak ada di papan kasus: {bad}; pilihan: {sorted(allowed)}")
        return v
