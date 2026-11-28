"""Pilihan untuk metadata kasus (daftar departemen dari config/departments.yaml)."""

from functools import lru_cache
from pathlib import Path

import yaml
from pydantic import BaseModel, field_validator

from app.settings import get_settings


class DepartmentsConfig(BaseModel):
    departments: list[str]

    @field_validator("departments")
    @classmethod
    def _clean(cls, v: list[str]) -> list[str]:
        out = [d.strip() for d in v if d and d.strip()]
        if len(set(out)) != len(out):
            raise ValueError("departemen duplikat")
        return out


def load_departments(path: Path) -> list[str]:
    if not path.is_file():
        return []
    return DepartmentsConfig.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")) or {"departments": []}).departments


@lru_cache
def get_departments() -> list[str]:
    s = get_settings()
    return load_departments(s.resolve(s.departments_config))
