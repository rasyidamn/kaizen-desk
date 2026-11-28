"""Kasus serupa: TF-IDF atas kasus tertutup, tanpa metadata pribadi."""

from app.domain import board, state_machine as sm
from app.models import Actor, Case, CaseResolution, CaseStatus, Hypothesis, HypothesisStatus
from app.similar import similar_cases, tokens
from tests.test_api import api  # noqa: F401  (fixture)


def closed_case(session, title, symptom, error, root=None, resolution=CaseResolution.SOLVED, **info):
    c = board.create_case(session, title, **info)
    board.set_field_value(session, c, "symptom", symptom, Actor.IT)
    board.set_field_value(session, c, "error_message", error, Actor.IT)
    if root:
        session.add(Hypothesis(case_id=c.id, priority=1, statement=root, rationale="-", status=HypothesisStatus.PROVEN))
    if resolution == CaseResolution.SOLVED:
        c.stage, c.status, c.resolution = "SELESAI", CaseStatus.CLOSED, resolution
        session.add(c)
        session.commit()
    else:
        sm.close_unresolved(session, c, resolution, "Duplikat dari KS-0001", Actor.IT)
    return c


def open_case(session, title, symptom, error):
    c = board.create_case(session, title)
    board.set_field_value(session, c, "symptom", symptom, Actor.IT)
    board.set_field_value(session, c, "error_message", error, Actor.IT)
    return c


def test_tokens_keep_error_codes_and_drop_stopwords():
    t = tokens("Muncul error 0x80070005 saat install KB5034441 di PC-nya, versi 5.2")
    assert "0x80070005" in t and "kb5034441" in t and "5.2" in t
    assert "saat" not in t and "di" not in t and "error" in t


def test_most_similar_first_and_open_or_self_excluded(session):
    printer = closed_case(session, "Printer jaringan offline", "Printer Keuangan offline tiap pagi",
                          "Printer status offline, spooler berhenti", root="IP printer berubah karena DHCP")
    closed_case(session, "Outlook minta password terus", "Outlook prompt kredensial berulang",
                "Need password", root="Token kredensial kadaluarsa")
    open_case(session, "Printer HRD offline juga", "Printer offline", "spooler berhenti")  # terbuka → tidak ikut
    cur = open_case(session, "Printer lantai 2 offline", "Printer sering offline sejak pagi", "spooler berhenti")

    hits = similar_cases(session, cur)
    assert [h.case_id for h in hits] == [printer.id]
    assert "printer" in hits[0].matched and "spooler" in hits[0].matched
    assert hits[0].root_cause == "IP printer berubah karena DHCP"
    assert all(h.case_id != cur.id for h in similar_cases(session, printer))


def test_error_code_match_ranks_above_generic_words(session):
    code = closed_case(session, "Update Windows gagal", "Instalasi update gagal di tengah", "0x80070005")
    closed_case(session, "Update Office gagal", "Update gagal terus", "Gagal update tanpa kode")
    cur = open_case(session, "Install aplikasi gagal", "Installer berhenti", "Error 0x80070005 access denied")
    hits = similar_cases(session, cur)
    assert hits and hits[0].case_id == code.id and "0x80070005" in hits[0].matched


def test_duplicate_included_with_note_and_invalid_excluded(session):
    dup = closed_case(session, "VPN putus tiap jam", "VPN disconnect tiap jam", "Koneksi VPN terputus",
                      resolution=CaseResolution.DUPLICATE)
    closed_case(session, "VPN putus salah lapor", "VPN disconnect tiap jam", "Koneksi VPN terputus",
                resolution=CaseResolution.INVALID)
    cur = open_case(session, "VPN sering putus", "VPN disconnect", "Koneksi VPN terputus")
    hits = similar_cases(session, cur)
    assert [h.case_id for h in hits] == [dup.id] and hits[0].note == "Duplikat dari KS-0001"


def test_personal_metadata_not_used(session):
    """Kesamaan nama pelapor / hostname tidak boleh membuat kasus dianggap mirip."""
    closed_case(session, "Monitor berkedip", "Layar berkedip", "Tidak ada pesan", reporter_name="Dewi Lestari",
                hostname="KEU-PC03", department="Keuangan")
    cur = board.create_case(session, "Keyboard macet", reporter_name="Dewi Lestari", hostname="KEU-PC03",
                            department="Keuangan")
    board.set_field_value(session, cur, "symptom", "Keyboard tidak merespons", Actor.IT)
    assert similar_cases(session, cur) == []


def test_similar_api_shape(api):
    client, engine, _ = api
    from sqlmodel import Session

    with Session(engine) as s:
        closed_case(s, "Printer jaringan offline", "Printer offline tiap pagi", "spooler berhenti",
                    root="IP printer berubah", reporter_name="Rahasia Orang")
        cur = open_case(s, "Printer offline lagi", "Printer offline", "spooler berhenti")
        cid = cur.id
    r = client.get(f"/api/cases/{cid}/similar")
    assert r.status_code == 200
    [hit] = r.json()
    assert hit["code"] == "KS-0001" and hit["resolution"] == "solved" and "Rahasia" not in str(hit)
    assert set(hit) == {"id", "code", "title", "resolution", "closed_at", "matched", "root_cause", "solution",
                        "note", "doc_id"}
    assert client.get("/api/cases/999/similar").status_code == 404
