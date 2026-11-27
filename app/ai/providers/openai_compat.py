"""API kompatibel OpenAI (/chat/completions): OpenRouter, Ollama, dll."""

import base64

import httpx
from pydantic import BaseModel

from app.ai.providers.base import ChatMessage, ImageInput, ProviderError


class OpenAICompatProvider:
    name = "openai_compat"

    def __init__(self, base_url: str, api_key: str, model: str, json_mode: bool = False,
                 timeout: float = 120.0, transport: httpx.BaseTransport | None = None):
        if not model:
            raise ProviderError("AI_MODEL belum diisi di .env")
        self.url = base_url.rstrip("/") + "/chat/completions"
        self.model = model
        self.json_mode = json_mode
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        self.client = httpx.Client(headers=headers, timeout=timeout, transport=transport)

    def build_payload(self, messages: list[ChatMessage], images: list[ImageInput] | None,
                      response_schema: type[BaseModel] | None) -> dict:
        out: list[dict] = [{"role": m.role, "content": m.content} for m in messages]
        if images:
            last_user = max(i for i, m in enumerate(out) if m["role"] == "user")
            parts: list[dict] = [{"type": "text", "text": out[last_user]["content"]}]
            for img in images:
                url = f"data:{img.mime};base64,{base64.b64encode(img.data).decode()}"
                parts.append({"type": "image_url", "image_url": {"url": url}})
            out[last_user]["content"] = parts
        payload: dict = {"model": self.model, "messages": out, "temperature": 0.2}
        if self.json_mode and response_schema is not None:
            payload["response_format"] = {"type": "json_object"}
        return payload

    def chat(self, messages, images=None, response_schema=None) -> str:
        payload = self.build_payload(messages, images, response_schema)
        try:
            r = self.client.post(self.url, json=payload)
        except httpx.HTTPError as e:
            raise ProviderError(f"Tidak bisa menghubungi model: {e.__class__.__name__}: {e}") from e
        if r.status_code >= 400:
            raise ProviderError(f"Model mengembalikan HTTP {r.status_code}: {r.text[:500]}")
        try:
            content = r.json()["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as e:
            raise ProviderError(f"Format respons tidak dikenal: {r.text[:500]}") from e
        if isinstance(content, list):  # beberapa provider mengembalikan parts
            content = "".join(p.get("text", "") for p in content if isinstance(p, dict))
        if not content:
            raise ProviderError("Model mengembalikan jawaban kosong")
        return content
