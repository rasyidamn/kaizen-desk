from enum import StrEnum
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field, model_validator

from app.settings import get_settings


class Stage(StrEnum):
    DATA = "DATA"
    HIPOTESIS = "HIPOTESIS"
    UJI = "UJI"
    SOLUSI = "SOLUSI"
    VERIFIKASI = "VERIFIKASI"
    DOKUMENTASI = "DOKUMENTASI"
    SELESAI = "SELESAI"

    @property
    def index(self) -> int:
        return list(Stage).index(self)

    def next(self) -> "Stage | None":
        order = list(Stage)
        i = order.index(self)
        return order[i + 1] if i + 1 < len(order) else None


class FieldDef(BaseModel):
    key: str
    label: str
    description: str = ""
    required: bool = True
    choices: list[str] | None = None
    ai_writable: bool = True


class GuardDef(BaseModel):
    name: str
    params: dict[str, Any] = Field(default_factory=dict)


class StageDef(BaseModel):
    key: Stage
    label: str
    fields: list[FieldDef] = Field(default_factory=list)
    guards: list[GuardDef] = Field(default_factory=list)
    reverts: list[Stage] = Field(default_factory=list)


class StagesConfig(BaseModel):
    stages: list[StageDef]

    @model_validator(mode="after")
    def _check(self) -> "StagesConfig":
        if [s.key for s in self.stages] != list(Stage):
            raise ValueError(f"urutan tahap di config harus {[s.value for s in Stage]}")
        keys = [f.key for s in self.stages for f in s.fields]
        dup = {k for k in keys if keys.count(k) > 1}
        if dup:
            raise ValueError(f"key field duplikat: {sorted(dup)}")
        for s in self.stages:
            for r in s.reverts:
                if r.index >= s.key.index:
                    raise ValueError(f"revert {s.key}->{r} harus ke tahap sebelumnya")
        return self

    def stage(self, key: Stage | str) -> StageDef:
        return self.stages[Stage(key).index]

    def field(self, key: str) -> tuple[StageDef, FieldDef]:
        for s in self.stages:
            for f in s.fields:
                if f.key == key:
                    return s, f
        raise KeyError(key)

    def all_fields(self) -> list[tuple[StageDef, FieldDef]]:
        return [(s, f) for s in self.stages for f in s.fields]


def load_config(path: Path) -> StagesConfig:
    from app.domain.state_machine import GUARDS  # hindari import melingkar

    cfg = StagesConfig.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))
    unknown = {g.name for s in cfg.stages for g in s.guards} - GUARDS.keys()
    if unknown:
        raise ValueError(f"guard tidak dikenal di config: {sorted(unknown)}")
    return cfg


@lru_cache
def get_config() -> StagesConfig:
    s = get_settings()
    return load_config(s.resolve(s.stages_config))
