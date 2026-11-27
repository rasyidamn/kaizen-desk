"""Validasi dan penyimpanan lampiran di folder lokal (data/attachments/<case_id>/)."""

import hashlib
import json
import uuid
from pathlib import Path

from sqlmodel import Session

from app.domain.errors import DomainError
from app.models import Attachment, Case
from app.settings import Settings, get_settings

IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}
TEXT_TYPES = {".txt": "text/plain", ".log": "text/plain", ".json": "application/json"}
ALLOWED = IMAGE_TYPES | TEXT_TYPES
_MAGIC = {"image/png": b"\x89PNG\r\n\x1a\n", "image/jpeg": b"\xff\xd8\xff"}


def decode_text(data: bytes) -> str:
    """Log Windows sering UTF-16 (dengan BOM); selain itu coba UTF-8, lalu cp1252."""
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16")
    if data.startswith(b"\xef\xbb\xbf"):
        return data[3:].decode("utf-8")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def validate_upload(filename: str, data: bytes, settings: Settings) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED:
        raise DomainError(f"Tipe file {ext or '(tanpa ekstensi)'} tidak diizinkan. Boleh: png, jpg, txt, log, json")
    if not data:
        raise DomainError("File kosong")
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise DomainError(f"Ukuran file melebihi {settings.max_upload_mb} MB")
    mime = ALLOWED[ext]
    if mime in _MAGIC and not data.startswith(_MAGIC[mime]):
        raise DomainError("Isi file tidak sesuai ekstensinya")
    if ext in TEXT_TYPES:
        if b"\x00" in data[:4096] and not data.startswith((b"\xff\xfe", b"\xfe\xff")):
            raise DomainError("File teks berisi data biner")
        if ext == ".json":
            try:
                json.loads(decode_text(data))
            except ValueError:
                raise DomainError("File JSON tidak valid") from None
    return mime


def save_attachment(s: Session, case: Case, filename: str, data: bytes, settings: Settings | None = None,
                    message_id: int | None = None) -> Attachment:
    settings = settings or get_settings()
    mime = validate_upload(filename, data, settings)
    ext = Path(filename).suffix.lower()
    rel = Path("attachments") / str(case.id) / f"{uuid.uuid4().hex}{ext}"
    dest = settings.resolve(settings.data_dir) / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    att = Attachment(case_id=case.id, message_id=message_id, original_name=filename.replace("\\", "/").rsplit("/", 1)[-1][:200],
                     stored_path=rel.as_posix(), mime=mime, size=len(data), sha256=hashlib.sha256(data).hexdigest())
    s.add(att)
    s.commit()
    s.refresh(att)
    return att


def read_bytes(att: Attachment, settings: Settings | None = None) -> bytes:
    settings = settings or get_settings()
    return (settings.resolve(settings.data_dir) / att.stored_path).read_bytes()


def is_image(att: Attachment) -> bool:
    return att.mime.startswith("image/")


def delete_attachment(s: Session, att: Attachment, settings: Settings | None = None) -> None:
    settings = settings or get_settings()
    (settings.resolve(settings.data_dir) / att.stored_path).unlink(missing_ok=True)
    s.delete(att)
    s.commit()
