from collections.abc import Iterator

from fastapi import HTTPException, Request
from sqlmodel import Session

from app.models import Case
from app.settings import Settings


def get_session(request: Request) -> Iterator[Session]:
    with Session(request.app.state.engine) as s:
        yield s


def get_settings_dep(request: Request) -> Settings:
    return request.app.state.settings


def load_case(s: Session, case_id: int) -> Case:
    case = s.get(Case, case_id)
    if not case:
        raise HTTPException(404, "Kasus tidak ditemukan")
    return case
