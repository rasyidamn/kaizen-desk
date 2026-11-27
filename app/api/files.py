"""Menyajikan lampiran. Gambar apa adanya; teks selalu di-decode ke UTF-8 text/plain. Tidak pernah dirender sebagai HTML."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, PlainTextResponse
from sqlmodel import Session

from app.api.deps import get_session, get_settings_dep
from app.attachments import decode_text
from app.models import Attachment
from app.settings import Settings

router = APIRouter()
HEADERS = {"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox"}


@router.get("/attachments/{att_id}")
def get_attachment(att_id: int, s: Annotated[Session, Depends(get_session)],
                   settings: Annotated[Settings, Depends(get_settings_dep)]):
    a = s.get(Attachment, att_id)
    if not a:
        raise HTTPException(404, "Lampiran tidak ditemukan")
    path = settings.resolve(settings.data_dir) / a.stored_path
    if not path.is_file():
        raise HTTPException(404, "File lampiran tidak ditemukan di disk")
    if a.mime.startswith("image/"):
        return FileResponse(path, media_type=a.mime, headers=HEADERS)
    return PlainTextResponse(decode_text(path.read_bytes()), headers=HEADERS)
