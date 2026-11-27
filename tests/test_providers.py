import json

import httpx
import pytest

from app.ai.providers.base import ChatMessage, ImageInput, ProviderError
from app.ai.providers.factory import get_provider
from app.ai.providers.fake import FakeProvider
from app.ai.providers.openai_compat import OpenAICompatProvider
from app.ai.schemas import DataOutput
from app.settings import Settings


def make(handler, json_mode=False):
    return OpenAICompatProvider("http://x/v1/", "sk-test", "vision-model", json_mode, transport=httpx.MockTransport(handler))


def test_payload_with_images_and_auth():
    seen = {}

    def handler(req: httpx.Request):
        seen["auth"] = req.headers.get("authorization")
        seen["url"] = str(req.url)
        seen["body"] = json.loads(req.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"reply":"hi"}'}}]})

    p = make(handler)
    out = p.chat([ChatMessage("system", "s"), ChatMessage("user", "u")], [ImageInput(b"\x89PNG..", "image/png")], DataOutput)
    assert out == '{"reply":"hi"}'
    assert seen["auth"] == "Bearer sk-test" and seen["url"] == "http://x/v1/chat/completions"
    content = seen["body"]["messages"][1]["content"]
    assert content[0] == {"type": "text", "text": "u"}
    assert content[1]["image_url"]["url"].startswith("data:image/png;base64,")
    assert "response_format" not in seen["body"]


def test_json_mode_flag():
    p = OpenAICompatProvider("http://x", "", "m", json_mode=True)
    assert p.build_payload([ChatMessage("user", "u")], None, DataOutput)["response_format"] == {"type": "json_object"}


def test_http_error_raises_provider_error():
    p = make(lambda r: httpx.Response(401, text="bad key"))
    with pytest.raises(ProviderError, match="401"):
        p.chat([ChatMessage("user", "u")])


def test_missing_model_rejected():
    with pytest.raises(ProviderError):
        OpenAICompatProvider("http://x", "", "")


def test_factory():
    assert isinstance(get_provider(Settings(ai_provider="fake")), FakeProvider)
    assert isinstance(get_provider(Settings(ai_provider="openai_compat", ai_model="m")), OpenAICompatProvider)
    with pytest.raises(ValueError):
        get_provider(Settings(ai_provider="lain"))
