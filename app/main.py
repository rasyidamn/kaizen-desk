from collections.abc import Callable
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from sqlalchemy.engine import Engine

from app.ai.providers.base import Provider
from app.ai.providers.factory import get_provider
from app.db import init_db, make_engine
from app.settings import ROOT, Settings, get_settings


def create_app(engine: Engine | None = None, settings: Settings | None = None,
               provider_factory: Callable[[], Provider] | None = None) -> FastAPI:
    settings = settings or get_settings()
    engine = engine or make_engine(settings.database_url)
    init_db(engine)

    app = FastAPI(title="Troubleshoot Copilot", docs_url=None, redoc_url=None)
    app.state.engine = engine
    app.state.settings = settings
    app.state.provider_factory = provider_factory or (lambda: get_provider(settings))

    from app.api import files
    from app.api.routes import install as install_api

    app.include_router(files.router)
    install_api(app)
    _mount_spa(app)  # terakhir: menangkap semua path lain untuk React Router

    return app


SPA_DIST = ROOT / "frontend" / "dist"


def _mount_spa(app: FastAPI, dist: Path = SPA_DIST) -> None:
    """Frontend React hasil build. Path yang bukan file di dist → index.html (deep link /cases/3)."""
    from fastapi.responses import FileResponse, PlainTextResponse

    if (dist / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="spa-assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str = ""):
        file = (dist / path).resolve()
        if path and file.is_file() and file.is_relative_to(dist.resolve()):
            return FileResponse(file)
        index = dist / "index.html"
        if not index.is_file():
            return PlainTextResponse("Frontend belum di-build. Jalankan di folder frontend: npm.cmd ci; npm.cmd run build",
                                     status_code=503)
        return FileResponse(index, headers={"Cache-Control": "no-cache"})


def __getattr__(name: str):  # `uvicorn app.main:app` tanpa membuat app saat import modul lain
    if name == "app":
        globals()["app"] = create_app()
        return globals()["app"]
    raise AttributeError(name)
