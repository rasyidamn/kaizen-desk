from app.ai.providers.base import Provider
from app.settings import Settings, get_settings


def get_provider(settings: Settings | None = None) -> Provider:
    s = settings or get_settings()
    if s.ai_provider == "fake":
        from app.ai.providers.fake import FakeProvider

        return FakeProvider()
    if s.ai_provider == "openai_compat":
        from app.ai.providers.openai_compat import OpenAICompatProvider

        return OpenAICompatProvider(s.ai_base_url, s.ai_api_key, s.ai_model, s.ai_json_mode, s.ai_timeout_s)
    raise ValueError(f"AI_PROVIDER tidak dikenal: {s.ai_provider}")
