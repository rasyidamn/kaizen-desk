"""Operasi papan kasus. Satu-satunya jalur yang mengubah fakta, hipotesis, dan uji.

Aturan aktor:
- AI (output JSON tervalidasi) boleh: mengisi field yang masih kosong / milik AI,
  menambah hipotesis, menambah usulan langkah uji.
- Hanya IT yang boleh: menandai field tidak diketahui/tidak relevan, mengubah status
  hipotesis, mencatat hasil uji, mengedit/menghapus/mengurutkan hipotesis.
"""

from typing import Any

from sqlmodel import Session, select

from app.domain.errors import DomainError, ForbiddenActor
from app.domain.options import get_departments
from app.domain.stages import Stage, StagesConfig, get_config
from app.models import (
    Actor,
    Case,
    CaseField,
    CasePriority,
    FieldStatus,
    Hypothesis,
    HypothesisStatus,
    HypothesisTest,
    TestOutcome,
    TimelineEvent,
    utcnow,
)

ACTIVE = (HypothesisStatus.OPEN, HypothesisStatus.TESTING, HypothesisStatus.PROVEN)
HYPOTHESIS_STAGES = (Stage.HIPOTESIS, Stage.UJI)


def _require_it(actor: Actor, what: str) -> None:
    if actor != Actor.IT:
        raise ForbiddenActor(f"Hanya IT yang boleh {what}")


def _stage(case: Case) -> Stage:
    return Stage(case.stage)


def log_event(s: Session, case: Case, kind: str, summary: str, actor: Actor, payload: dict[str, Any] | None = None) -> None:
    s.add(TimelineEvent(case_id=case.id, kind=kind, summary=summary, actor=actor, payload=payload))


# ---------- kasus & field ----------

# Metadata kasus yang boleh diubah lewat create_case/update_case_info, dengan panjang maksimal.
INFO_FIELDS: dict[str, tuple[str, int]] = {
    "title": ("Judul", 200),
    "ticket_no": ("No. tiket", 50),
    "reporter_name": ("Pelapor", 100),
    "reporter_contact": ("Kontak pelapor", 100),
    "hostname": ("PC / hostname", 64),
    "department": ("Departemen", 100),
}


def _clean_info(info: dict[str, Any], current_department: str | None = None) -> dict[str, Any]:
    """Validasi metadata kasus. String kosong → None. Departemen harus dari config (atau nilai lama kasus ini)."""
    unknown = set(info) - set(INFO_FIELDS) - {"priority"}
    if unknown:
        raise DomainError(f"Field kasus tidak dikenal: {', '.join(sorted(unknown))}")
    out: dict[str, Any] = {}
    for key, raw in info.items():
        if key == "priority":
            try:
                out[key] = CasePriority(raw or CasePriority.MEDIUM)
            except ValueError:
                raise DomainError(f"Prioritas tidak dikenal: {raw}") from None
            continue
        label, limit = INFO_FIELDS[key]
        val = " ".join(str(raw).split()) if raw is not None else ""
        if len(val) > limit:
            raise DomainError(f"{label} maksimal {limit} karakter")
        out[key] = val or None
    if "title" in out and not out["title"]:
        raise DomainError("Judul kasus wajib diisi")
    dep = out.get("department")
    if dep and dep not in get_departments() and dep != current_department:
        raise DomainError(f"Departemen '{dep}' tidak ada di daftar (config/departments.yaml)")
    return out


def create_case(s: Session, title: str, ticket_no: str | None = None, cfg: StagesConfig | None = None,
                **info: Any) -> Case:
    """Buat kasus. `info` opsional: reporter_name, reporter_contact, hostname, department, priority."""
    cfg = cfg or get_config()
    clean = _clean_info({"title": title, "ticket_no": ticket_no, **info})
    case = Case(**clean)
    s.add(case)
    s.flush()
    for st, f in cfg.all_fields():
        s.add(CaseField(case_id=case.id, stage=st.key.value, key=f.key))
    log_event(s, case, "stage", "Kasus dibuat", Actor.IT)
    s.commit()
    s.refresh(case)
    return case


def update_case_info(s: Session, case: Case, actor: Actor, **info: Any) -> list[str]:
    """Ubah judul/tiket/metadata kasus (hanya IT). Return daftar field yang berubah."""
    _require_it(actor, "mengubah detail kasus")
    clean = _clean_info(info, current_department=case.department)
    changed = [k for k, v in clean.items() if getattr(case, k) != v]
    if not changed:
        return []
    for k in changed:
        setattr(case, k, clean[k])
    s.add(case)
    labels = [INFO_FIELDS[k][0] if k in INFO_FIELDS else "Prioritas" for k in changed]
    log_event(s, case, "case", f"Detail kasus diubah: {', '.join(labels)}", actor, {"fields": changed})
    s.commit()
    s.refresh(case)
    return changed


def get_fields(s: Session, case: Case, cfg: StagesConfig | None = None) -> dict[str, CaseField]:
    """Field kasus; baris yang belum ada (field baru di config) dibuat kosong."""
    cfg = cfg or get_config()
    rows = {f.key: f for f in s.exec(select(CaseField).where(CaseField.case_id == case.id))}
    missing = False
    for st, f in cfg.all_fields():
        if f.key not in rows:
            rows[f.key] = CaseField(case_id=case.id, stage=st.key.value, key=f.key)
            s.add(rows[f.key])
            missing = True
    if missing:
        s.commit()
    return rows


def _field_for_edit(s: Session, case: Case, key: str, cfg: StagesConfig) -> tuple[CaseField, Any]:
    try:
        st, fdef = cfg.field(key)
    except KeyError:
        raise DomainError(f"Field tidak dikenal: {key}") from None
    if st.key.index > _stage(case).index:
        raise DomainError(f"Field '{fdef.label}' milik tahap {st.label} yang belum dibuka")
    return get_fields(s, case, cfg)[key], fdef


def set_field_value(s: Session, case: Case, key: str, value: str, actor: Actor, cfg: StagesConfig | None = None) -> bool:
    """Isi field. Return False jika diabaikan (AI tidak menimpa isian IT)."""
    cfg = cfg or get_config()
    row, fdef = _field_for_edit(s, case, key, cfg)
    value = (value or "").strip()
    if not value:
        raise DomainError(f"Isi field '{fdef.label}' kosong")
    if fdef.choices and value not in fdef.choices:
        raise DomainError(f"'{fdef.label}' harus salah satu dari {fdef.choices}")
    if actor not in (Actor.IT, Actor.AI):
        raise ForbiddenActor("Aktor tidak sah untuk mengisi field")
    if actor == Actor.AI and not fdef.ai_writable:
        raise ForbiddenActor(f"Field '{fdef.label}' hanya boleh diisi IT")
    if actor == Actor.AI and row.status != FieldStatus.EMPTY and row.source == Actor.IT:
        return False
    row.value, row.status, row.reason, row.source, row.updated_at = value, FieldStatus.FILLED, None, actor, utcnow()
    s.add(row)
    log_event(s, case, "field", f"{fdef.label} diisi", actor, {"key": key, "value": value})
    s.commit()
    return True


def mark_field(s: Session, case: Case, key: str, status: FieldStatus, reason: str, actor: Actor, cfg: StagesConfig | None = None) -> None:
    _require_it(actor, "menandai field tidak diketahui/tidak relevan")
    if status not in (FieldStatus.UNKNOWN, FieldStatus.NOT_RELEVANT):
        raise DomainError("Status penandaan harus 'unknown' atau 'not_relevant'")
    reason = (reason or "").strip()
    if not reason:
        raise DomainError("Alasan wajib diisi")
    cfg = cfg or get_config()
    row, fdef = _field_for_edit(s, case, key, cfg)
    row.value, row.status, row.reason, row.source, row.updated_at = None, status, reason, actor, utcnow()
    s.add(row)
    log_event(s, case, "field", f"{fdef.label} ditandai {status.value}", actor, {"key": key, "reason": reason})
    s.commit()


def clear_field(s: Session, case: Case, key: str, actor: Actor, cfg: StagesConfig | None = None) -> None:
    _require_it(actor, "mengosongkan field")
    cfg = cfg or get_config()
    row, fdef = _field_for_edit(s, case, key, cfg)
    row.value, row.status, row.reason, row.source, row.updated_at = None, FieldStatus.EMPTY, None, None, utcnow()
    s.add(row)
    log_event(s, case, "field", f"{fdef.label} dikosongkan", actor, {"key": key})
    s.commit()


# ---------- hipotesis ----------

def list_hypotheses(s: Session, case: Case) -> list[Hypothesis]:
    return list(s.exec(select(Hypothesis).where(Hypothesis.case_id == case.id).order_by(Hypothesis.priority, Hypothesis.id)))


def active_hypotheses(s: Session, case: Case) -> list[Hypothesis]:
    return [h for h in list_hypotheses(s, case) if h.status in ACTIVE]


def _get_hyp(s: Session, case: Case, hyp_id: int) -> Hypothesis:
    h = s.get(Hypothesis, hyp_id)
    if not h or h.case_id != case.id:
        raise DomainError("Hipotesis tidak ditemukan pada kasus ini")
    return h


def _require_stage(case: Case, allowed: tuple[Stage, ...], what: str) -> None:
    if _stage(case) not in allowed:
        raise DomainError(f"{what} hanya bisa di tahap {', '.join(a.value for a in allowed)}")


def add_hypothesis(s: Session, case: Case, statement: str, rationale: str, actor: Actor) -> Hypothesis:
    _require_stage(case, HYPOTHESIS_STAGES, "Menambah hipotesis")
    if actor not in (Actor.IT, Actor.AI):
        raise ForbiddenActor("Aktor tidak sah")
    statement, rationale = (statement or "").strip(), (rationale or "").strip()
    if not statement or not rationale:
        raise DomainError("Hipotesis dan alasannya wajib diisi")
    prio = max((h.priority for h in active_hypotheses(s, case)), default=0) + 1
    h = Hypothesis(case_id=case.id, priority=prio, statement=statement, rationale=rationale, source=actor)
    s.add(h)
    s.flush()
    log_event(s, case, "hypothesis", f"Hipotesis #{prio} ditambahkan", actor, {"id": h.id, "statement": statement})
    s.commit()
    s.refresh(h)
    return h


def edit_hypothesis(s: Session, case: Case, hyp_id: int, statement: str, rationale: str, actor: Actor) -> None:
    _require_it(actor, "mengedit hipotesis")
    _require_stage(case, HYPOTHESIS_STAGES, "Mengedit hipotesis")
    h = _get_hyp(s, case, hyp_id)
    if not statement.strip() or not rationale.strip():
        raise DomainError("Hipotesis dan alasannya wajib diisi")
    h.statement, h.rationale, h.updated_at = statement.strip(), rationale.strip(), utcnow()
    s.add(h)
    log_event(s, case, "hypothesis", f"Hipotesis #{h.priority} diedit", actor, {"id": h.id})
    s.commit()


def delete_hypothesis(s: Session, case: Case, hyp_id: int, actor: Actor) -> None:
    _require_it(actor, "menghapus hipotesis")
    _require_stage(case, HYPOTHESIS_STAGES, "Menghapus hipotesis")
    h = _get_hyp(s, case, hyp_id)
    for t in s.exec(select(HypothesisTest).where(HypothesisTest.hypothesis_id == h.id)):
        s.delete(t)
    s.delete(h)
    log_event(s, case, "hypothesis", f"Hipotesis #{h.priority} dihapus", actor, {"statement": h.statement})
    s.flush()
    _renumber(s, case, [x.id for x in active_hypotheses(s, case)])
    s.commit()


def _renumber(s: Session, case: Case, ordered_ids: list[int]) -> None:
    for i, hid in enumerate(ordered_ids, start=1):
        h = _get_hyp(s, case, hid)
        h.priority = i
        s.add(h)


def reorder_hypotheses(s: Session, case: Case, ordered_ids: list[int], actor: Actor) -> None:
    _require_it(actor, "mengubah urutan prioritas")
    _require_stage(case, HYPOTHESIS_STAGES, "Mengubah urutan")
    active = {h.id for h in active_hypotheses(s, case)}
    if set(ordered_ids) != active or len(ordered_ids) != len(active):
        raise DomainError("Urutan harus memuat semua hipotesis aktif tepat satu kali")
    _renumber(s, case, ordered_ids)
    log_event(s, case, "hypothesis", "Urutan prioritas diubah", actor, {"order": ordered_ids})
    s.commit()


def set_hypothesis_status(s: Session, case: Case, hyp_id: int, status: HypothesisStatus, actor: Actor, evidence_note: str | None = None) -> None:
    _require_it(actor, "mengubah status hipotesis")
    _require_stage(case, (Stage.UJI,), "Mengubah status hipotesis")
    h = _get_hyp(s, case, hyp_id)
    note = (evidence_note or "").strip() or None
    tests = tests_for(s, h)
    if status == HypothesisStatus.PROVEN:
        if not any(t.outcome == TestOutcome.SUPPORTS for t in tests):
            raise DomainError("Status terbukti butuh minimal satu hasil uji yang mendukung")
        if not note:
            raise DomainError("Status terbukti wajib disertai catatan bukti: bagaimana penyebab ini menjelaskan IS dan IS NOT")
    elif status == HypothesisStatus.REJECTED:
        if not note and not any(t.outcome != TestOutcome.PENDING for t in tests):
            raise DomainError("Status ditolak wajib disertai bukti (hasil uji atau catatan bukti)")
    old = h.status
    h.status, h.updated_at = status, utcnow()
    if note:
        h.evidence_note = note
    s.add(h)
    log_event(s, case, "hypothesis", f"Hipotesis #{h.priority}: {old.value} → {status.value}", actor,
              {"id": h.id, "from": old.value, "to": status.value, "evidence": note})
    s.commit()


# ---------- uji ----------

def tests_for(s: Session, h: Hypothesis) -> list[HypothesisTest]:
    return list(s.exec(select(HypothesisTest).where(HypothesisTest.hypothesis_id == h.id).order_by(HypothesisTest.id)))


def add_test(s: Session, case: Case, hyp_id: int, step: str, expected_result: str, actor: Actor) -> HypothesisTest:
    _require_stage(case, (Stage.UJI,), "Menambah langkah uji")
    if actor not in (Actor.IT, Actor.AI):
        raise ForbiddenActor("Aktor tidak sah")
    h = _get_hyp(s, case, hyp_id)
    if not step.strip() or not expected_result.strip():
        raise DomainError("Langkah uji dan hasil yang diharapkan wajib diisi")
    t = HypothesisTest(hypothesis_id=h.id, step=step.strip(), expected_result=expected_result.strip(), source=actor)
    s.add(t)
    s.flush()
    log_event(s, case, "test", f"Langkah uji untuk hipotesis #{h.priority} ditambahkan", actor, {"test_id": t.id})
    s.commit()
    s.refresh(t)
    return t


def record_test_result(s: Session, case: Case, test_id: int, actual_output: str, outcome: TestOutcome, actor: Actor, attachment_id: int | None = None) -> None:
    _require_it(actor, "mencatat hasil uji")
    _require_stage(case, (Stage.UJI,), "Mencatat hasil uji")
    t = s.get(HypothesisTest, test_id)
    if not t:
        raise DomainError("Langkah uji tidak ditemukan")
    h = _get_hyp(s, case, t.hypothesis_id)
    if outcome == TestOutcome.PENDING:
        raise DomainError("Hasil uji harus mendukung/membantah/tidak meyakinkan")
    if not (actual_output or "").strip() and attachment_id is None:
        raise DomainError("Tempelkan output atau lampirkan screenshot hasil uji")
    t.actual_output, t.outcome, t.attachment_id, t.updated_at = (actual_output or "").strip() or None, outcome, attachment_id, utcnow()
    s.add(t)
    log_event(s, case, "test", f"Hasil uji hipotesis #{h.priority}: {outcome.value}", actor, {"test_id": t.id})
    s.commit()
