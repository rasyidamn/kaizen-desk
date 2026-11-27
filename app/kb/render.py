"""Render dokumen KB ke Markdown dan ekspor (hanya dokumen yang disetujui)."""

import re
import unicodedata

import yaml

from app.kb.sections import SECTIONS
from app.models import Case, DocStatus, KBDocument
from app.settings import Settings

# Bagian yang dirender sebagai judul/metadata, bukan sebagai sub-bab biasa.
_META = {"judul", "kategori", "perangkat_aplikasi", "no_tiket"}


def slugify(text: str, max_len: int = 60) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return (text[:max_len].rstrip("-")) or "artikel"


def to_markdown(doc: KBDocument, case: Case) -> str:
    sec = doc.sections or {}
    meta = {
        "judul": sec.get("judul") or case.title,
        "kategori": sec.get("kategori") or "",
        "perangkat_aplikasi": sec.get("perangkat_aplikasi") or "",
        "no_tiket": sec.get("no_tiket") or "",
        "kasus_id": case.id,
        "status": doc.status.value,
        "disetujui_oleh": doc.reviewer_name if doc.status == DocStatus.APPROVED else "",
        "tanggal": doc.updated_at.date().isoformat() if doc.updated_at else "",
    }
    out = ["---", yaml.safe_dump(meta, allow_unicode=True, sort_keys=False).strip(), "---", "", f"# {meta['judul']}", ""]
    out.append(f"**Kategori:** {meta['kategori'] or '-'}  ")
    out.append(f"**Perangkat/Aplikasi:** {meta['perangkat_aplikasi'] or '-'}  ")
    if meta["no_tiket"]:
        out.append(f"**No. Tiket:** {meta['no_tiket']}  ")
    out.append("")
    for s in SECTIONS:
        if s.key in _META:
            continue
        body = (sec.get(s.key) or "").strip() or "-"
        if s.key == "pesan_error" and body != "-" and not body.startswith("("):
            body = "```\n" + body + "\n```"
        out += [f"## {s.label}", "", body, ""]
    return "\n".join(out).rstrip() + "\n"


def export_markdown(doc: KBDocument, case: Case, settings: Settings) -> str:
    if doc.status != DocStatus.APPROVED:
        raise ValueError("Hanya dokumen yang disetujui yang boleh diekspor")
    kb_dir = settings.resolve(settings.kb_dir)
    kb_dir.mkdir(parents=True, exist_ok=True)
    name = f"{case.id:04d}-{slugify((doc.sections or {}).get('judul') or case.title)}.md"
    tmp = kb_dir / (name + ".tmp")
    tmp.write_text(to_markdown(doc, case), encoding="utf-8")
    tmp.replace(kb_dir / name)
    return name
