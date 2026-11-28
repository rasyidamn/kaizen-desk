from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    database_url: str = f"sqlite:///{ROOT / 'data' / 'app.db'}"
    data_dir: Path = ROOT / "data"
    stages_config: Path = ROOT / "config" / "stages.yaml"
    departments_config: Path = ROOT / "config" / "departments.yaml"
    prompts_dir: Path = ROOT / "prompts"
    kb_dir: Path = ROOT / "kb"

    ai_provider: str = "fake"
    ai_base_url: str = "https://openrouter.ai/api/v1"
    ai_api_key: str = ""
    ai_model: str = ""
    ai_json_mode: bool = False
    ai_timeout_s: float = 120.0
    ai_max_retries: int = 2
    ai_max_attachment_chars: int = 8000
    ai_history_messages: int = 20

    max_upload_mb: int = 5
    timezone: str = "Asia/Jakarta"

    def resolve(self, p: Path) -> Path:
        return p if p.is_absolute() else ROOT / p


@lru_cache
def get_settings() -> Settings:
    return Settings()
