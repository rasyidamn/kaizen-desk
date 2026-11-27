"""Bagian tetap artikel KB dan draf dasar yang dibangun langsung dari papan kasus (tanpa AI)."""

from dataclasses import dataclass

from sqlmodel import Session, select

from app.domain import board
from app.domain.stages import StagesConfig, get_config
from app.models import Case, FieldStatus, HypothesisStatus, StageTransition, TestOutcome


@dataclass(frozen=True)
class Section:
    key: str
    label: str
    owner: str  # "board" = diisi kode dari papan kasus; "ai" = boleh dirapikan AI
    rows: int = 4


SECTIONS: list[Section] = [
    Section("judul", "Judul", "ai", 1),
    Section("kategori", "Kategori", "ai", 1),
    Section("perangkat_aplikasi", "Perangkat/Aplikasi", "ai", 2),
    Section("gejala", "Gejala", "ai", 5),
    Section("pesan_error", "Pesan error persis", "board", 3),
    Section("lingkungan", "Lingkungan", "board", 3),
    Section("akar_masalah", "Akar Masalah + Bukti", "board", 8),
    Section("langkah_solusi", "Langkah Solusi", "ai", 8),
    Section("sudah_dicoba_gagal", "Yang Sudah Dicoba tapi Gagal", "board", 6),
    Section("pencegahan", "Pencegahan", "ai", 4),
    Section("catatan_tidak_diketahui", 'Catatan field "tidak diketahui"', "board", 4),
    Section("no_tiket", "No. Tiket", "board", 1),
]
SECTION_KEYS = [s.key for s in SECTIONS]
BOARD_OWNED = {s.key for s in SECTIONS if s.owner == "board"}
REQUIRED_FOR_REVIEW = ("judul", "kategori", "gejala", "akar_masalah", "langkah_solusi")
STATUS_LABEL = {FieldStatus.UNKNOWN: "tidak diketahui", FieldStatus.NOT_RELEVANT: "tidak relevan"}


def _clip(text: str | None, n: int = 600) -> str:
    text = (text or "").strip()
    return text if len(text) <= n else text[:n] + " …"


def _field_text(row, label: str) -> str:
    if row.status == FieldStatus.FILLED:
        return row.value or ""
    if row.status in STATUS_LABEL:
        return f"({STATUS_LABEL[row.status]}: {row.reason})"
    return ""


def build_base_sections(s: Session, case: Case, cfg: StagesConfig | None = None) -> dict[str, str]:
    """Draf lengkap hanya dari papan kasus. Bagian 'board' selalu diambil dari sini."""
    cfg = cfg or get_config()
    rows = board.get_fields(s, case, cfg)
    labels = {f.key: f.label for _, f in cfg.all_fields()}
    v = lambda k: _field_text(rows[k], labels[k]) if k in rows else ""  # noqa: E731
    hyps = board.list_hypotheses(s, case)

    proven = []
    for h in hyps:
        if h.status != HypothesisStatus.PROVEN:
            continue
        lines = [f"**{h.statement}**", "", f"Bukti: {h.evidence_note or '-'}"]
        for t in board.tests_for(s, h):
            if t.outcome == TestOutcome.SUPPORTS:
                lines += ["", f"Uji: `{_clip(t.step, 300)}`", f"Hasil: {_clip(t.actual_output) or '(lihat lampiran)'}"]
        proven.append("\n".join(lines))

    failed = []
    for h in hyps:
        if h.status != HypothesisStatus.REJECTED:
            continue
        line = f"- {h.statement} — ditolak. Bukti: {h.evidence_note or '-'}"
        for t in board.tests_for(s, h):
            if t.outcome == TestOutcome.REFUTES:
                line += f"\n  - Uji `{_clip(t.step, 200)}` → {_clip(t.actual_output, 300) or '(lihat lampiran)'}"
        failed.append(line)
    backs = s.exec(select(StageTransition).where(StageTransition.case_id == case.id, StageTransition.direction == "back")
                   .order_by(StageTransition.id)).all()
    failed += [f"- Kembali dari {b.from_stage} ke {b.to_stage}: {b.reason}" for b in backs]

    unknown = [f"- {labels[k]}: {STATUS_LABEL[r.status]} — {r.reason}"
               for k, r in rows.items() if r.status in STATUS_LABEL and k in labels]

    gejala = v("symptom")
    for key, title in (("scope_affected", "Terjadi pada"), ("scope_not_affected", "Tidak terjadi pada"),
                       ("since_and_changes", "Sejak / perubahan"), ("frequency", "Frekuensi")):
        if v(key):
            gejala += f"\n\n{title}: {v(key)}"
    langkah = v("solution_steps")
    if v("solution_applied_to"):
        langkah += f"\n\nDiterapkan pada: {v('solution_applied_to')}"
    if v("verification_method"):
        langkah += f"\n\nVerifikasi: {v('verification_method')}"

    return {
        "judul": case.title,
        "kategori": "Lainnya",
        "perangkat_aplikasi": "",
        "gejala": gejala.strip(),
        "pesan_error": v("error_message"),
        "lingkungan": v("environment") or "(tidak dicatat)",
        "akar_masalah": "\n\n---\n\n".join(proven) or "(belum ada hipotesis terbukti)",
        "langkah_solusi": langkah.strip(),
        "sudah_dicoba_gagal": "\n".join(failed) or "(tidak ada)",
        "pencegahan": v("prevention"),
        "catatan_tidak_diketahui": "\n".join(unknown) or "(tidak ada)",
        "no_tiket": case.ticket_no or "",
    }


def allowed_refs(s: Session, case: Case, cfg: StagesConfig | None = None) -> set[str]:
    rows = board.get_fields(s, case, cfg or get_config())
    refs = {f"field:{k}" for k, r in rows.items() if r.status == FieldStatus.FILLED}
    refs |= {f"hipotesis:{h.id}" for h in board.list_hypotheses(s, case)}
    return refs
