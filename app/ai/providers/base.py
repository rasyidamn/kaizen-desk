from dataclasses import dataclass
from typing import Literal, Protocol

from pydantic import BaseModel


@dataclass
class ChatMessage:
    role: Literal["system", "user", "assistant"]
    content: str


@dataclass
class ImageInput:
    data: bytes
    mime: str
    label: str = ""


class ProviderError(Exception):
    """Gagal menghubungi model (jaringan, HTTP error, respons tanpa konten)."""


class Provider(Protocol):
    name: str

    def chat(
        self,
        messages: list[ChatMessage],
        images: list[ImageInput] | None = None,
        response_schema: type[BaseModel] | None = None,
    ) -> str:
        """Kembalikan teks mentah jawaban model. Validasi dilakukan di ai/structured.py."""
        ...
