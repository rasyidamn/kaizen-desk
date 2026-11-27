"""Panggil model, ekstrak JSON, validasi Pydantic, ulang dengan pesan error bila gagal."""

import json
import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError

from app.ai.providers.base import ChatMessage, ImageInput, Provider, ProviderError

T = TypeVar("T", bound=BaseModel)

# on_attempt(attempt, raw_response, error_or_None)
AttemptLogger = Callable[[int, str, str | None], None]


class AIOutputError(Exception):
    def __init__(self, message: str, last_raw: str = "", attempts: int = 0):
        self.last_raw, self.attempts = last_raw, attempts
        super().__init__(message)


_FENCE = re.compile(r"```(?:json)?\s*(.*?)```", re.S | re.I)


def extract_json(text: str) -> Any:
    """Ambil objek JSON pertama dari teks (toleran terhadap code fence dan teks pengantar)."""
    text = (text or "").strip()
    candidates = [m.group(1).strip() for m in _FENCE.finditer(text)] + [text]
    dec = json.JSONDecoder()
    for c in candidates:
        for i, ch in enumerate(c):
            if ch == "{":
                try:
                    obj, _ = dec.raw_decode(c, i)
                    return obj
                except json.JSONDecodeError:
                    continue
    raise ValueError("tidak ditemukan objek JSON yang valid di jawaban")


def _format_error(e: Exception) -> str:
    if isinstance(e, ValidationError):
        return "; ".join(f"{'.'.join(str(p) for p in err['loc']) or '(root)'}: {err['msg']}" for err in e.errors())
    return str(e)


@dataclass
class StructuredResult:
    data: BaseModel
    raw: str
    attempts: int


def call_structured(
    provider: Provider,
    messages: list[ChatMessage],
    schema: type[T],
    images: list[ImageInput] | None = None,
    context: dict[str, Any] | None = None,
    max_retries: int = 2,
    on_attempt: AttemptLogger | None = None,
) -> StructuredResult:
    msgs = list(messages)
    raw, err = "", ""
    for attempt in range(1, max_retries + 2):
        try:
            raw = provider.chat(msgs, images, schema)
        except ProviderError as e:
            if on_attempt:
                on_attempt(attempt, "", f"provider: {e}")
            raise AIOutputError(f"Gagal menghubungi model: {e}", "", attempt) from e
        try:
            obj = extract_json(raw)
            data = schema.model_validate(obj, context=context)
        except (ValueError, ValidationError) as e:
            err = _format_error(e)
            if on_attempt:
                on_attempt(attempt, raw, err)
            msgs = msgs + [
                ChatMessage("assistant", raw[:4000]),
                ChatMessage("user", "Jawaban sebelumnya tidak valid: " + err +
                            "\nKirim ulang HANYA satu objek JSON yang sesuai skema, tanpa teks lain."),
            ]
            continue
        if on_attempt:
            on_attempt(attempt, raw, None)
        return StructuredResult(data, raw, attempt)
    raise AIOutputError(f"Output AI tidak valid setelah {max_retries + 1} percobaan: {err}", raw, max_retries + 1)
