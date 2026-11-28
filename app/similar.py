"""Kasus serupa: mencari kasus tertutup yang mirip dengan kasus berjalan (TF-IDF cosine, tanpa AI).

Korpus hanya berisi teks teknis (judul, gejala, pesan error, lingkungan, akar masalah, solusi, artikel KB).
Metadata pribadi (pelapor, kontak, hostname, departemen) tidak pernah dipakai. Skala ratusan kasus cukup tanpa indeks.
"""

import math
import re
from collections import Counter
from dataclasses import dataclass, field

from sqlmodel import Session, select

from app.models import (Case, CaseField, CaseResolution, CaseStatus, DocStatus, FieldStatus, Hypothesis,
                        HypothesisStatus, KBDocument, StageTransition)

# Resolusi yang isinya berguna sebagai rujukan. Salah lapor / dibatalkan tidak membawa pengetahuan.
USEFUL = (CaseResolution.SOLVED, CaseResolution.DUPLICATE, CaseResolution.SELF_RESOLVED)
QUERY_FIELDS = ("symptom", "error_message", "environment")
CORPUS_FIELDS = QUERY_FIELDS + ("solution_steps",)
KB_SECTIONS = ("judul", "gejala", "pesan_error", "akar_masalah", "langkah_solusi")
MIN_SCORE = 0.1
MAX_TERMS = 6

TOKEN = re.compile(r"[0-9a-z]+(?:[._-][0-9a-z]+)*")
STOPWORDS = frozenset("""
yang dan di ke dari ini itu untuk dengan pada tidak bisa ada atau juga saat jika sudah akan dalam oleh karena
sebagai lagi masih hanya setelah sejak belum harus hal agar tetapi namun maka lalu kami saya dia mereka user pc
semua beberapa sering kadang selalu ketika muncul jadi apa tapi seperti lebih kurang baru lama mau sama
the and for with not are was is to of in on at it be as by an or no can cannot when after from this that
""".split())


def tokens(text: str) -> list[str]:
    out = []
    for t in TOKEN.findall((text or "").lower()):
        if t.endswith("nya") and len(t) > 5:
            t = t[:-3]
        if t in STOPWORDS or (len(t) < 3 and not any(ch.isdigit() for ch in t)):
            continue
        out.append(t)
    return out


def _is_code(t: str) -> bool:
    """Kode error / KB / versi (0x80070005, kb5034441, 5.2): lebih menentukan daripada kata biasa."""
    return any(ch.isdigit() for ch in t) and len(t) >= 4


@dataclass
class SimilarHit:
    case_id: int
    title: str
    resolution: str
    closed_at: object
    score: float
    matched: list[str]
    root_cause: str | None
    solution: str | None
    doc_id: int | None
    note: str | None = None  # keterangan penutupan (duplikat/hilang sendiri)


@dataclass
class _Doc:
    case: Case
    text: list[str] = field(default_factory=list)
    root_cause: str | None = None
    solution: str | None = None
    doc_id: int | None = None
    note: str | None = None


def _clip(text: str | None, n: int = 220) -> str | None:
    text = " ".join((text or "").split())
    if not text:
        return None
    return text if len(text) <= n else text[:n].rsplit(" ", 1)[0] + " …"


def _filled(s: Session, case_ids: list[int], keys: tuple[str, ...]) -> dict[int, dict[str, str]]:
    rows = s.exec(select(CaseField).where(CaseField.case_id.in_(case_ids), CaseField.key.in_(keys),
                                          CaseField.status == FieldStatus.FILLED)).all()
    out: dict[int, dict[str, str]] = {}
    for r in rows:
        if r.value:
            out.setdefault(r.case_id, {})[r.key] = r.value
    return out


def query_text(s: Session, case: Case) -> str:
    vals = _filled(s, [case.id], QUERY_FIELDS).get(case.id, {})
    return "\n".join([case.title, *(vals.get(k, "") for k in QUERY_FIELDS)])


def _corpus(s: Session, exclude_id: int) -> list[_Doc]:
    cases = s.exec(select(Case).where(Case.status == CaseStatus.CLOSED, Case.resolution.in_(USEFUL),
                                      Case.id != exclude_id)).all()
    if not cases:
        return []
    ids = [c.id for c in cases]
    docs = {c.id: _Doc(c, [c.title]) for c in cases}
    for cid, vals in _filled(s, ids, CORPUS_FIELDS).items():
        d = docs[cid]
        d.text += [vals.get(k, "") for k in CORPUS_FIELDS]
        d.solution = vals.get("solution_steps")
    for h in s.exec(select(Hypothesis).where(Hypothesis.case_id.in_(ids),
                                             Hypothesis.status == HypothesisStatus.PROVEN)).all():
        d = docs[h.case_id]
        d.text += [h.statement, h.evidence_note or ""]
        d.root_cause = d.root_cause or h.statement
    for kb in s.exec(select(KBDocument).where(KBDocument.case_id.in_(ids), KBDocument.status == DocStatus.APPROVED)
                     .order_by(KBDocument.id)).all():
        d, sec = docs[kb.case_id], kb.sections or {}
        d.text += [str(sec.get(k) or "") for k in KB_SECTIONS]
        d.doc_id = kb.id
        d.solution = sec.get("langkah_solusi") or d.solution
    for t in s.exec(select(StageTransition).where(StageTransition.case_id.in_(ids), StageTransition.direction == "close")
                    .order_by(StageTransition.id)).all():
        docs[t.case_id].note = t.reason
    return list(docs.values())


def _vector(toks: list[str], idf: dict[str, float]) -> dict[str, float]:
    tf = Counter(toks)
    vec = {t: (1 + math.log(n)) * idf.get(t, 0.0) * (2.0 if _is_code(t) else 1.0) for t, n in tf.items()}
    return {t: w for t, w in vec.items() if w > 0}


def _norm(v: dict[str, float]) -> float:
    return math.sqrt(sum(w * w for w in v.values())) or 1.0


def similar_cases(s: Session, case: Case, limit: int = 3) -> list[SimilarHit]:
    q_toks = tokens(query_text(s, case))
    corpus = _corpus(s, case.id)
    if not q_toks or not corpus:
        return []
    doc_toks = [tokens("\n".join(d.text)) for d in corpus]
    n = len(corpus) + 1
    df = Counter(t for toks in doc_toks + [q_toks] for t in set(toks))
    idf = {t: math.log((n + 1) / (c + 0.5)) for t, c in df.items()}  # tetap positif walau term ada di semua dokumen
    qv = _vector(q_toks, idf)
    qn = _norm(qv)

    hits = []
    for d, toks in zip(corpus, doc_toks):
        dv = _vector(toks, idf)
        common = {t: qv[t] * dv[t] for t in qv.keys() & dv.keys()}
        if not common:
            continue
        score = sum(common.values()) / (qn * _norm(dv))
        if score < MIN_SCORE:
            continue
        matched = [t for t, _ in sorted(common.items(), key=lambda kv: -kv[1])[:MAX_TERMS]]
        hits.append(SimilarHit(
            case_id=d.case.id, title=d.case.title, resolution=d.case.resolution.value, closed_at=d.case.closed_at,
            score=score, matched=matched, root_cause=_clip(d.root_cause), solution=_clip(d.solution),
            doc_id=d.doc_id, note=_clip(d.note)))
    hits.sort(key=lambda h: (-h.score, -h.case_id))
    return hits[:limit]
