"""CLI: uv run tc <perintah>"""

import tempfile
from pathlib import Path

import typer
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, select

from app.db import get_engine, init_db, make_engine
from app.settings import ROOT, get_settings

app = typer.Typer(no_args_is_help=True, add_completion=False, help="Troubleshoot Copilot")


@app.command("init-db")
def init_db_cmd():
    """Buat tabel database (aman dijalankan berulang)."""
    init_db(get_engine())
    typer.echo(f"Database siap: {get_settings().database_url}")


@app.command()
def seed(force: bool = typer.Option(False, "--force", help="Tambahkan walau database sudah berisi kasus")):
    """Isi 3 kasus contoh (data dummy)."""
    from app.seed import seed as run_seed

    engine = get_engine()
    init_db(engine)
    with Session(engine) as s:
        created = run_seed(s, force=force)
        if not created:
            typer.echo("Database sudah berisi kasus; tidak ada yang ditambahkan (pakai --force untuk tetap menambah).")
        for c in created:
            typer.echo(f"  #{c.id} {c.title} [{c.stage}]")


@app.command("ai-check")
def ai_check():
    """Uji koneksi model dari .env: teks + gambar → JSON tervalidasi. Tidak menyentuh database utama."""
    from app.ai import orchestrator
    from app.ai.providers.base import ProviderError
    from app.ai.providers.factory import get_provider
    from app.domain import board
    from app.models import AICallLog

    settings = get_settings()
    typer.echo(f"Provider: {settings.ai_provider} · model: {settings.ai_model or '-'} · base: {settings.ai_base_url}")
    if settings.ai_provider == "fake":
        typer.echo("AI_PROVIDER=fake → tidak ada model sungguhan yang diuji. Isi .env dulu (lihat README).")
    try:
        provider = get_provider(settings)
    except (ProviderError, ValueError) as e:
        typer.secho(f"GAGAL: {e}", fg="red")
        raise typer.Exit(1)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_settings = settings.model_copy(update={"data_dir": Path(tmp)})
        engine = make_engine("sqlite:///:memory:", poolclass=StaticPool)
        init_db(engine)
        with Session(engine) as s:
            case = board.create_case(s, "ai-check")
            img = (ROOT / "seed" / "screenshots" / "akunpro_error.png").read_bytes()
            res = orchestrator.handle_message(
                s, case, "User Keuangan tidak bisa membuka AkunPro sejak Senin. Pesan error ada di screenshot.",
                [("akunpro_error.png", img)], provider, settings=tmp_settings)
            logs = s.exec(select(AICallLog).order_by(AICallLog.id)).all()
            if not res.ok:
                typer.secho(f"GAGAL setelah {len(logs)} percobaan: {res.error}", fg="red")
                if logs and logs[-1].raw_response:
                    typer.echo("Respons mentah terakhir:\n" + logs[-1].raw_response[:2000])
                raise typer.Exit(1)
            typer.secho(f"OK dalam {len(logs)} percobaan.", fg="green")
            typer.echo(f"Balasan: {res.ai_message.content}")
            fields = {k: r.value for k, r in board.get_fields(s, case).items() if r.value}
            typer.echo(f"Field terisi: {fields}")
            if "error_message" in fields and "denied" in fields["error_message"].lower():
                typer.echo("Vision: pesan error dari screenshot terbaca.")
            else:
                typer.echo("Vision: pesan error dari screenshot TIDAK terekstrak (cek apakah model mendukung gambar).")


@app.command()
def backup(out: Path = typer.Option(Path("backups"), "--out", help="Folder tujuan (relatif ke folder proyek)")):
    """Backup zip: snapshot database (SQLite backup API) + lampiran + log AI + kb/. Aman saat server berjalan."""
    from app.backup import make_backup

    try:
        path, manifest = make_backup(get_settings(), out)
    except (ValueError, FileNotFoundError, RuntimeError) as e:
        typer.secho(f"GAGAL: {e}", fg="red")
        raise typer.Exit(1)
    t = manifest["tables"]
    typer.secho(f"Backup dibuat: {path}", fg="green")
    typer.echo(f"  kasus: {t.get('cases', 0)} | dokumen KB: {t.get('kb_documents', 0)} | "
               f"lampiran: {manifest['files']['attachments']} file | kb/: {manifest['files']['kb']} file")


@app.command("export-case")
def export_case_cmd(case_id: int, out: Path = typer.Option(None, "--out", help="File tujuan (default: exports/kasus-NNNN.json)")):
    """Ekspor satu kasus lengkap ke JSON (papan, chat, uji, timeline, metrik, dokumen)."""
    import json

    from app.backup import export_case

    settings = get_settings()
    engine = get_engine()
    with Session(engine) as s:
        try:
            data = export_case(s, case_id)
        except LookupError as e:
            typer.secho(str(e), fg="red")
            raise typer.Exit(1)
    path = settings.resolve(out or Path("exports") / f"kasus-{case_id:04d}.json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    typer.secho(f"Diekspor: {path}", fg="green")


@app.command()
def serve(host: str = "127.0.0.1", port: int = 8000, reload: bool = False):
    """Jalankan web app."""
    import uvicorn

    uvicorn.run("app.main:app", host=host, port=port, reload=reload)


@app.command()
def dev(port: int = 8000, ui_port: int = 5173, ui: bool = typer.Option(True, help="Jalankan juga Vite dev server")):
    """Mode pengembangan: server auto-reload + frontend dengan hot reload. Buka http://localhost:5173."""
    import shutil
    import subprocess

    import uvicorn

    frontend = ROOT / "frontend"
    vite = None
    if ui:
        npm = shutil.which("npm")
        if not npm:
            typer.secho("npm tidak ditemukan: frontend tidak dijalankan (pakai --no-ui untuk menyembunyikan pesan ini).",
                        fg="yellow")
        elif not (frontend / "node_modules").is_dir():
            typer.secho("frontend/node_modules belum ada. Jalankan dulu: cd frontend && npm ci", fg="red")
            raise typer.Exit(1)
        else:
            import os

            env = {**os.environ, "TC_API": f"http://127.0.0.1:{port}"}  # proxy /api Vite → backend ini
            vite = subprocess.Popen([npm, "run", "dev", "--", "--port", str(ui_port), "--strictPort"], cwd=frontend, env=env)
            typer.secho(f"Frontend (hot reload): http://localhost:{ui_port}", fg="green")
    try:
        # Backend di-reload bila kode Python, prompt, atau config tahap berubah. data/ tidak dipantau.
        uvicorn.run("app.main:app", host="127.0.0.1", port=port, reload=True,
                    reload_dirs=[str(ROOT / d) for d in ("app", "prompts", "config")],
                    reload_includes=["*.py", "*.md", "*.yaml"])
    finally:
        if vite and vite.poll() is None:
            vite.terminate()
            try:
                vite.wait(5)
            except subprocess.TimeoutExpired:
                vite.kill()


if __name__ == "__main__":
    app()
