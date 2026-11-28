from pathlib import Path

import pytest
from sqlmodel import select

from app.domain import board, state_machine as sm
from app.domain.errors import DomainError, ForbiddenActor, GateBlocked
from app.domain.stages import Stage, load_config
from app.models import (
    Actor,
    CaseStatus,
    DocStatus,
    FieldStatus,
    HypothesisStatus,
    KBDocument,
    StageTransition,
    TestOutcome,
)
from tests.conftest import fill_stage_fields


def to_uji(session, case, cfg):
    fill_stage_fields(session, case, cfg)
    sm.advance(session, case, Actor.IT, cfg)
    h1 = board.add_hypothesis(session, case, "Folder ProgramData tidak bisa ditulis user", "Error akses tulis", Actor.AI)
    h2 = board.add_hypothesis(session, case, "UAC virtualisasi registry", "Hanya saat non-admin", Actor.AI)
    sm.advance(session, case, Actor.IT, cfg)
    return h1, h2


def prove(session, case, h):
    t = board.add_test(session, case, h.id, "icacls C:\\ProgramData\\App", "Users tidak punya (M)", Actor.AI)
    board.record_test_result(session, case, t.id, "BUILTIN\\Users:(RX)", TestOutcome.SUPPORTS, Actor.IT)
    board.set_hypothesis_status(session, case, h.id, HypothesisStatus.PROVEN, Actor.IT,
                                "Izin RX hanya di PC v5.2 (IS), PC v5.1 punya M (IS NOT)")


def test_config_loads_and_order(cfg):
    assert [s.key for s in cfg.stages] == list(Stage)
    assert cfg.stage(Stage.DATA).fields


def test_config_rejects_unknown_guard(tmp_path: Path, cfg):
    data = cfg.model_dump(mode="json")
    data["stages"][0]["guards"] = [{"name": "tidak_ada"}]
    import yaml

    p = tmp_path / "s.yaml"
    p.write_text(yaml.safe_dump(data))
    with pytest.raises(ValueError, match="guard tidak dikenal"):
        load_config(p)


def test_data_has_five_required_and_optional_do_not_block(session, case, cfg):
    fields = cfg.stage(Stage.DATA).fields
    assert [f.key for f in fields if f.required] == [
        "symptom", "error_message", "scope_affected", "scope_not_affected", "since_and_changes"]
    assert {f.key for f in fields if not f.required} == {"frequency", "environment"}
    fill_stage_fields(session, case, cfg)  # hanya field wajib
    assert sm.evaluate_gate(session, case, cfg).ok


def test_new_case_starts_in_data_with_empty_fields(session, case, cfg):
    assert case.stage == Stage.DATA
    rows = board.get_fields(session, case, cfg)
    assert all(r.status == FieldStatus.EMPTY for r in rows.values())


def test_data_gate_lists_missing_fields(session, case, cfg):
    g = sm.evaluate_gate(session, case, cfg)
    assert not g.ok
    assert len(g.unmet) == len([f for f in cfg.stage(Stage.DATA).fields if f.required])
    with pytest.raises(GateBlocked):
        sm.advance(session, case, Actor.IT, cfg)
    assert case.stage == Stage.DATA


def test_unknown_and_not_relevant_satisfy_gate_with_reason(session, case, cfg):
    fill_stage_fields(session, case, cfg)
    board.mark_field(session, case, "since_and_changes", FieldStatus.UNKNOWN, "User tidak ingat", Actor.IT, cfg)
    board.mark_field(session, case, "error_message", FieldStatus.NOT_RELEVANT, "Aplikasi tertutup tanpa pesan", Actor.IT, cfg)
    assert sm.evaluate_gate(session, case, cfg).ok
    assert sm.advance(session, case, Actor.IT, cfg) == Stage.HIPOTESIS


@pytest.mark.parametrize("reason", ["", "   ", None])
def test_mark_field_requires_reason(session, case, cfg, reason):
    with pytest.raises(DomainError):
        board.mark_field(session, case, "since_and_changes", FieldStatus.UNKNOWN, reason, Actor.IT, cfg)


def test_only_it_can_mark_field(session, case, cfg):
    with pytest.raises(ForbiddenActor):
        board.mark_field(session, case, "since_and_changes", FieldStatus.UNKNOWN, "x", Actor.AI, cfg)


def test_ai_cannot_advance_or_revert(session, case, cfg):
    fill_stage_fields(session, case, cfg)
    with pytest.raises(ForbiddenActor):
        sm.advance(session, case, Actor.AI, cfg)
    with pytest.raises(ForbiddenActor):
        sm.advance(session, case, Actor.SYSTEM, cfg)
    assert case.stage == Stage.DATA


def test_ai_does_not_overwrite_it_field(session, case, cfg):
    board.set_field_value(session, case, "symptom", "dari IT", Actor.IT, cfg)
    assert board.set_field_value(session, case, "symptom", "dari AI", Actor.AI, cfg) is False
    assert board.get_fields(session, case, cfg)["symptom"].value == "dari IT"
    assert board.set_field_value(session, case, "error_message", "0xc0000022", Actor.AI, cfg) is True
    assert board.set_field_value(session, case, "error_message", "0xc0000005", Actor.AI, cfg) is True


def test_future_stage_field_locked(session, case, cfg):
    with pytest.raises(DomainError, match="belum dibuka"):
        board.set_field_value(session, case, "solution_steps", "x", Actor.IT, cfg)


def test_hypothesis_gate_count(session, case, cfg):
    fill_stage_fields(session, case, cfg)
    sm.advance(session, case, Actor.IT, cfg)
    board.add_hypothesis(session, case, "H1", "alasan", Actor.AI)
    assert not sm.evaluate_gate(session, case, cfg).ok
    board.add_hypothesis(session, case, "H2", "alasan", Actor.AI)
    assert sm.evaluate_gate(session, case, cfg).ok
    board.add_hypothesis(session, case, "H3", "alasan", Actor.IT)
    h4 = board.add_hypothesis(session, case, "H4", "alasan", Actor.IT)
    assert not sm.evaluate_gate(session, case, cfg).ok
    board.delete_hypothesis(session, case, h4.id, Actor.IT)
    assert [h.priority for h in board.active_hypotheses(session, case)] == [1, 2, 3]
    assert sm.evaluate_gate(session, case, cfg).ok


def test_reorder_hypotheses(session, case, cfg):
    fill_stage_fields(session, case, cfg)
    sm.advance(session, case, Actor.IT, cfg)
    a = board.add_hypothesis(session, case, "A", "r", Actor.AI)
    b = board.add_hypothesis(session, case, "B", "r", Actor.AI)
    board.reorder_hypotheses(session, case, [b.id, a.id], Actor.IT)
    assert [h.statement for h in board.active_hypotheses(session, case)] == ["B", "A"]
    with pytest.raises(DomainError):
        board.reorder_hypotheses(session, case, [a.id], Actor.IT)
    with pytest.raises(ForbiddenActor):
        board.reorder_hypotheses(session, case, [a.id, b.id], Actor.AI)


def test_hypothesis_status_only_by_it_in_uji(session, case, cfg):
    h1, _ = to_uji(session, case, cfg)
    with pytest.raises(ForbiddenActor):
        board.set_hypothesis_status(session, case, h1.id, HypothesisStatus.PROVEN, Actor.AI, "bukti")
    session.refresh(h1)
    assert h1.status == HypothesisStatus.OPEN


def test_status_change_not_allowed_outside_uji(session, case, cfg):
    fill_stage_fields(session, case, cfg)
    sm.advance(session, case, Actor.IT, cfg)
    h = board.add_hypothesis(session, case, "A", "r", Actor.AI)
    with pytest.raises(DomainError):
        board.set_hypothesis_status(session, case, h.id, HypothesisStatus.TESTING, Actor.IT)


def test_proven_requires_supporting_test(session, case, cfg):
    h1, _ = to_uji(session, case, cfg)
    with pytest.raises(DomainError, match="mendukung"):
        board.set_hypothesis_status(session, case, h1.id, HypothesisStatus.PROVEN, Actor.IT, "catatan")
    t = board.add_test(session, case, h1.id, "step", "expected", Actor.AI)
    board.record_test_result(session, case, t.id, "out", TestOutcome.REFUTES, Actor.IT)
    with pytest.raises(DomainError, match="mendukung"):
        board.set_hypothesis_status(session, case, h1.id, HypothesisStatus.PROVEN, Actor.IT, "catatan")
    session.refresh(h1)
    assert h1.status == HypothesisStatus.OPEN


def test_proven_requires_is_isnot_note(session, case, cfg):
    h1, _ = to_uji(session, case, cfg)
    t = board.add_test(session, case, h1.id, "step", "expected", Actor.AI)
    board.record_test_result(session, case, t.id, "out", TestOutcome.SUPPORTS, Actor.IT)
    for note in (None, "  "):
        with pytest.raises(DomainError, match="IS NOT"):
            board.set_hypothesis_status(session, case, h1.id, HypothesisStatus.PROVEN, Actor.IT, note)
    board.set_hypothesis_status(session, case, h1.id, HypothesisStatus.PROVEN, Actor.IT, "menjelaskan IS/IS NOT")
    session.refresh(h1)
    assert h1.status == HypothesisStatus.PROVEN


def test_rejected_requires_evidence(session, case, cfg):
    h1, _ = to_uji(session, case, cfg)
    with pytest.raises(DomainError, match="bukti"):
        board.set_hypothesis_status(session, case, h1.id, HypothesisStatus.REJECTED, Actor.IT)


def test_solusi_locked_without_proven_hypothesis(session, case, cfg):
    h1, h2 = to_uji(session, case, cfg)
    board.set_hypothesis_status(session, case, h1.id, HypothesisStatus.REJECTED, Actor.IT, "icacls menunjukkan Modify ada")
    g = sm.evaluate_gate(session, case, cfg)
    assert not g.ok and any("terbukti" in u for u in g.unmet)
    with pytest.raises(GateBlocked):
        sm.advance(session, case, Actor.IT, cfg)


def test_gate_guard_catches_proven_without_support(session, case, cfg):
    # Pertahanan lapis kedua: data yang lolos dari board (mis. edit DB manual) tetap tertahan di gerbang.
    h1, _ = to_uji(session, case, cfg)
    h1.status = HypothesisStatus.PROVEN
    session.add(h1); session.commit()
    g = sm.evaluate_gate(session, case, cfg)
    assert not g.ok and any("mendukung" in u for u in g.unmet)


def test_solusi_invariant_holds_even_if_config_drops_guard(session, case, cfg):
    stripped = cfg.model_copy(deep=True)
    stripped.stage(Stage.UJI).guards = []
    to_uji(session, case, stripped)
    g = sm.evaluate_gate(session, case, stripped)
    assert not g.ok and any("terbukti" in u for u in g.unmet)


def test_full_happy_path_and_transitions_logged(session, case, cfg):
    h1, _ = to_uji(session, case, cfg)
    prove(session, case, h1)
    assert sm.advance(session, case, Actor.IT, cfg) == Stage.SOLUSI
    fill_stage_fields(session, case, cfg)
    assert sm.advance(session, case, Actor.IT, cfg) == Stage.VERIFIKASI
    fill_stage_fields(session, case, cfg, {"verification_result": "berhasil"})
    assert sm.advance(session, case, Actor.IT, cfg) == Stage.DOKUMENTASI
    assert not sm.evaluate_gate(session, case, cfg).ok
    session.add(KBDocument(case_id=case.id, status=DocStatus.APPROVED))
    session.commit()
    assert sm.advance(session, case, Actor.IT, cfg) == Stage.SELESAI
    assert case.status == CaseStatus.CLOSED and case.closed_at
    trans = session.exec(select(StageTransition).where(StageTransition.case_id == case.id)).all()
    assert [t.to_stage for t in trans] == ["HIPOTESIS", "UJI", "SOLUSI", "VERIFIKASI", "DOKUMENTASI", "SELESAI"]
    assert not sm.evaluate_gate(session, case, cfg).ok


def test_verification_failed_blocks_then_revert(session, case, cfg):
    h1, _ = to_uji(session, case, cfg)
    prove(session, case, h1)
    sm.advance(session, case, Actor.IT, cfg)
    fill_stage_fields(session, case, cfg)
    sm.advance(session, case, Actor.IT, cfg)
    fill_stage_fields(session, case, cfg, {"verification_result": "gagal"})
    with pytest.raises(GateBlocked):
        sm.advance(session, case, Actor.IT, cfg)
    with pytest.raises(DomainError, match="Alasan"):
        sm.revert(session, case, Stage.UJI, "", Actor.IT, cfg)
    with pytest.raises(DomainError, match="Tidak boleh"):
        sm.revert(session, case, Stage.DATA, "x", Actor.IT, cfg)
    sm.revert(session, case, Stage.UJI, "Masalah muncul lagi setelah reboot", Actor.IT, cfg)
    assert case.stage == Stage.UJI
    back = session.exec(select(StageTransition).where(StageTransition.direction == "back")).one()
    assert back.reason and back.from_stage == "VERIFIKASI"


def test_revert_uji_to_hipotesis_after_all_rejected(session, case, cfg):
    h1, h2 = to_uji(session, case, cfg)
    for h in (h1, h2):
        board.set_hypothesis_status(session, case, h.id, HypothesisStatus.REJECTED, Actor.IT, "dibantah")
    sm.revert(session, case, Stage.HIPOTESIS, "Semua hipotesis ditolak", Actor.IT, cfg)
    assert not sm.evaluate_gate(session, case, cfg).ok  # 0 hipotesis aktif
    board.add_hypothesis(session, case, "Antivirus memblokir", "Muncul setelah update AV", Actor.AI)
    board.add_hypothesis(session, case, "Profil user korup", "Hanya user tertentu", Actor.AI)
    assert [h.priority for h in board.active_hypotheses(session, case)] == [1, 2]
    assert sm.evaluate_gate(session, case, cfg).ok


def test_invalid_choice_rejected(session, case, cfg):
    h1, _ = to_uji(session, case, cfg)
    prove(session, case, h1)
    sm.advance(session, case, Actor.IT, cfg)
    fill_stage_fields(session, case, cfg)
    sm.advance(session, case, Actor.IT, cfg)
    with pytest.raises(DomainError, match="salah satu"):
        board.set_field_value(session, case, "verification_result", "mungkin", Actor.IT, cfg)


def test_record_test_requires_output(session, case, cfg):
    h1, _ = to_uji(session, case, cfg)
    t = board.add_test(session, case, h1.id, "step", "expected", Actor.AI)
    with pytest.raises(DomainError):
        board.record_test_result(session, case, t.id, "", TestOutcome.SUPPORTS, Actor.IT)
    with pytest.raises(ForbiddenActor):
        board.record_test_result(session, case, t.id, "out", TestOutcome.SUPPORTS, Actor.AI)


def test_stage_overview(session, case, cfg):
    fill_stage_fields(session, case, cfg)
    sm.advance(session, case, Actor.IT, cfg)
    ov = sm.stage_overview(case, cfg)
    assert [o["state"] for o in ov[:3]] == ["done", "active", "pending"]


# ---------- tutup tanpa solusi / buka kembali ----------

def test_close_unresolved_and_reopen_to_original_stage(session, case, cfg):
    from app.models import CaseResolution

    to_uji(session, case, cfg)
    with pytest.raises(DomainError, match="wajib"):
        sm.close_unresolved(session, case, "duplicate", "  ", Actor.IT)
    with pytest.raises(ForbiddenActor):
        sm.close_unresolved(session, case, "duplicate", "dup", Actor.AI)
    with pytest.raises(DomainError, match="alur tahap"):
        sm.close_unresolved(session, case, "solved", "x", Actor.IT)
    with pytest.raises(DomainError, match="tidak valid"):
        sm.close_unresolved(session, case, "ngawur", "x", Actor.IT)

    sm.close_unresolved(session, case, CaseResolution.DUPLICATE, "Duplikat dari KS-0001", Actor.IT)
    assert (case.stage, case.status, case.resolution) == ("SELESAI", CaseStatus.CLOSED, CaseResolution.DUPLICATE)
    assert case.closed_at is not None
    states = {st["key"]: st["state"] for st in sm.stage_overview(case, cfg, "UJI")}
    assert states["UJI"] == "done" and states["SOLUSI"] == states["DOKUMENTASI"] == "skipped"
    assert states["SELESAI"] == "done"
    assert sm.last_close(session, case).reason == "Duplikat dari KS-0001"

    with pytest.raises(DomainError):
        sm.close_unresolved(session, case, "duplicate", "lagi", Actor.IT)  # sudah tertutup
    with pytest.raises(DomainError, match="wajib"):
        sm.reopen(session, case, "", Actor.IT)
    assert sm.reopen(session, case, "Ternyata beda masalah", Actor.IT) == Stage.UJI
    assert (case.status, case.resolution, case.closed_at) == (CaseStatus.OPEN, None, None)
    assert sm.last_close(session, case) is None
    dirs = [t.direction for t in session.exec(select(StageTransition).where(StageTransition.case_id == case.id))]
    assert dirs[-2:] == ["close", "reopen"]


def test_cannot_close_in_dokumentasi_and_solved_cannot_reopen(session, case, cfg):
    from app.models import CaseResolution

    case.stage = Stage.DOKUMENTASI.value
    session.add(case)
    session.commit()
    assert not sm.can_close(case)
    with pytest.raises(DomainError, match="Dokumentasi"):
        sm.close_unresolved(session, case, "cancelled", "batal", Actor.IT)
    session.add(KBDocument(case_id=case.id, status=DocStatus.APPROVED))
    session.commit()
    sm.advance(session, case, Actor.IT, cfg)
    assert case.resolution == CaseResolution.SOLVED
    assert not sm.can_reopen(case)
    with pytest.raises(DomainError, match="tanpa solusi"):
        sm.reopen(session, case, "coba", Actor.IT)
