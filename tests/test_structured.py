import json

import pytest
from pydantic import ValidationError
from sqlmodel import select

from app.ai import orchestrator
from app.ai.providers.base import ChatMessage
from app.ai.providers.fake import FakeProvider
from app.ai.schemas import DataOutput, HypothesisOutput, reject_probability
from app.ai.structured import AIOutputError, call_structured, extract_json
from app.domain import board
from app.models import Actor, AICallLog, FieldStatus, Message
from tests.conftest import to_hipotesis

VALID_DATA = json.dumps({"reply": "ok", "extracted_fields": [{"key": "symptom", "value": "AkunPro tidak bisa dibuka"}],
                         "questions": [], "suggest_advance": False})


def hyp(n=2, **extra):
    return json.dumps({"reply": "usulan", "hypotheses": [
        {"priority": i, "statement": f"Penyebab nomor {i}", "rationale": f"Alasan nomor {i}"} for i in range(1, n + 1)
    ], **extra})


@pytest.mark.parametrize("text", [
    VALID_DATA,
    f"```json\n{VALID_DATA}\n```",
    f"Berikut jawabannya:\n{VALID_DATA}\nSemoga membantu.",
])
def test_extract_json_variants(text):
    assert extract_json(text)["reply"] == "ok"


def test_extract_json_fails_on_prose():
    with pytest.raises(ValueError):
        extract_json("maaf saya tidak bisa")


def test_valid_first_try():
    p = FakeProvider([VALID_DATA])
    r = call_structured(p, [ChatMessage("user", "x")], DataOutput)
    assert r.attempts == 1 and r.data.extracted_fields[0].key == "symptom"


def test_retry_includes_validation_error_then_succeeds():
    logs = []
    p = FakeProvider(["bukan json", '{"reply": "x", "status_hipotesis": "proven"}', VALID_DATA])
    r = call_structured(p, [ChatMessage("user", "x")], DataOutput, on_attempt=lambda *a: logs.append(a))
    assert r.attempts == 3
    second_call = p.calls[1]["messages"]
    assert "tidak valid" in second_call[-1].content and "JSON" in second_call[-1].content
    assert "status_hipotesis" in p.calls[2]["messages"][-1].content  # error extra field dikirim balik
    assert [e is None for _, _, e in logs] == [False, False, True]


def test_gives_up_after_two_retries():
    p = FakeProvider(["x", "y", "z", VALID_DATA])
    with pytest.raises(AIOutputError) as ei:
        call_structured(p, [ChatMessage("user", "x")], DataOutput, max_retries=2)
    assert ei.value.attempts == 3 and ei.value.last_raw == "z" and len(p.calls) == 3


def test_unknown_field_key_rejected_via_context():
    with pytest.raises(ValidationError):
        DataOutput.model_validate(json.loads(VALID_DATA.replace("symptom", "solution_steps")),
                                  context={"allowed_field_keys": {"symptom"}})


@pytest.mark.parametrize("text", ["Kemungkinan 70%", "probabilitas: 0.6", "80% yakin ini penyebabnya",
                                  "peluang sekitar 3/10", "confidence 90 persen"])
def test_probability_rejected(text):
    with pytest.raises(ValueError):
        reject_probability(text)


@pytest.mark.parametrize("text", ["Disk C: 95% penuh", "kemungkinan besar driver printer", "kemungkinan ada 2 GPO bentrok"])
def test_factual_numbers_allowed(text):
    assert reject_probability(text) == text


def test_hypothesis_schema_rules():
    HypothesisOutput.model_validate_json(hyp(3))
    with pytest.raises(ValidationError):  # 4 hipotesis
        HypothesisOutput.model_validate_json(hyp(4))
    bad = json.loads(hyp(2)); bad["hypotheses"][1]["priority"] = 1
    with pytest.raises(ValidationError):  # prioritas ganda
        HypothesisOutput.model_validate(bad)
    bad = json.loads(hyp(2)); bad["hypotheses"][0]["probability"] = 0.7
    with pytest.raises(ValidationError):  # field tambahan
        HypothesisOutput.model_validate(bad)
    bad = json.loads(hyp(2)); bad["hypotheses"][0]["rationale"] = "Kemungkinan 70% karena update"
    with pytest.raises(ValidationError):
        HypothesisOutput.model_validate(bad)


def _snapshot(session, case, cfg):
    session.refresh(case)
    return (case.stage,
            {k: (r.value, r.status) for k, r in board.get_fields(session, case, cfg).items()},
            [(h.statement, h.status, h.priority) for h in board.list_hypotheses(session, case)])


def test_invalid_output_leaves_state_unchanged_and_logs_raw(session, case, cfg, settings):
    before = _snapshot(session, case, cfg)
    p = FakeProvider(["sampah-1", "sampah-2", '{"reply": ""}'])
    res = orchestrator.handle_message(session, case, "Gejala: aplikasi crash", None, p, cfg, settings)
    assert not res.ok and "tidak valid" in res.error
    assert _snapshot(session, case, cfg) == before
    assert not session.exec(select(Message).where(Message.role == Actor.AI)).all()
    logs = session.exec(select(AICallLog)).all()
    assert [l.raw_response for l in logs] == ["sampah-1", "sampah-2", '{"reply": ""}'] and not any(l.ok for l in logs)
    raw_file = (settings.data_dir / "logs" / "ai_raw.jsonl").read_text(encoding="utf-8")
    assert "sampah-1" in raw_file and raw_file.count("\n") == 3


def test_data_stage_applies_fields_but_not_over_it(session, case, cfg, settings):
    board.set_field_value(session, case, "error_message", "0xc0000022 dari IT", Actor.IT, cfg)
    out = json.dumps({"reply": "ok", "extracted_fields": [
        {"key": "symptom", "value": "Tidak bisa dibuka"}, {"key": "error_message", "value": "versi AI"}],
        "questions": ["IS NOT?"], "suggest_advance": True})
    res = orchestrator.handle_message(session, case, "pesan", None, FakeProvider([out]), cfg, settings)
    assert res.ok and res.applied == ["field:symptom"] and "error_message" in res.skipped[0]
    rows = board.get_fields(session, case, cfg)
    assert rows["symptom"].source == Actor.AI and rows["symptom"].status == FieldStatus.FILLED
    assert rows["error_message"].value == "0xc0000022 dari IT"
    assert res.ai_message.ai_payload["suggest_advance"] is True
    session.refresh(case)
    assert case.stage == "DATA"  # saran AI tidak memindahkan tahap


def test_hypothesis_stage_adds_up_to_limit_and_dedupes(session, case, cfg, settings):
    to_hipotesis(session, case, cfg)
    board.add_hypothesis(session, case, "Penyebab nomor 1", "dari IT", Actor.IT)
    res = orchestrator.handle_message(session, case, "usulkan", None, FakeProvider([hyp(3)]), cfg, settings)
    assert res.ok
    hs = board.active_hypotheses(session, case)
    assert [h.statement for h in hs] == ["Penyebab nomor 1", "Penyebab nomor 2", "Penyebab nomor 3"]
    assert [h.source for h in hs] == [Actor.IT, Actor.AI, Actor.AI]
    assert any("duplikat" in x for x in res.skipped)


def test_unsupported_stage_returns_error(session, case, cfg, settings):
    case.stage = "DOKUMENTASI"
    res = orchestrator.handle_message(session, case, "halo", None, FakeProvider(), cfg, settings)
    assert not res.ok and "belum tersedia" in res.error


def test_default_fake_runs_without_api_key(session, case, cfg, settings):
    res = orchestrator.handle_message(session, case, "User Keuangan tidak bisa buka AkunPro", None, FakeProvider(), cfg, settings)
    assert res.ok and board.get_fields(session, case, cfg)["symptom"].value.startswith("User Keuangan")
    to_hipotesis(session, case, cfg)
    res = orchestrator.handle_message(session, case, "usulkan hipotesis", None, FakeProvider(), cfg, settings)
    assert res.ok and len(board.active_hypotheses(session, case)) == 3
