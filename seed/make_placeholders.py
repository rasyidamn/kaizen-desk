"""Buat screenshot placeholder (data dummy). Jalankan: uv run python seed/make_placeholders.py"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).parent / "screenshots"
SHOTS = {
    "akunpro_error.png": ("AkunPro 5.2", [
        "Unhandled exception has occurred in your application.",
        "",
        "Access to the path 'C:\\ProgramData\\AkunPro\\config.dat' is denied.",
        "",
        "[ Details ]                         [ Continue ]  [ Quit ]"]),
    "drive_share_missing.png": ("File Explorer - This PC", [
        "Devices and drives",
        "  Local Disk (C:)        118 GB free of 237 GB",
        "  DVD RW Drive (D:)",
        "",
        "Network locations",
        "  Arsip (\\\\fs01) (P:)",
        "  (drive S: Keuangan tidak muncul)"]),
    "printer_offline.png": ("Settings - Printers & scanners", [
        "HP-LJ-Lt2-Keuangan",
        "  Status: Offline",
        "  Port: 192.168.10.45",
        "",
        "Microsoft Print to PDF",
        "  Status: Ready"]),
}


def font(size: int):
    for name in ("DejaVuSans.ttf", "arial.ttf", "Arial.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for fname, (title, lines) in SHOTS.items():
        img = Image.new("RGB", (760, 300), "#f3f3f3")
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, 760, 36], fill="#2b579a")
        d.text((12, 9), title, fill="white", font=font(16))
        y = 54
        for line in lines:
            d.text((20, y), line, fill="#1d1d1d", font=font(15))
            y += 26
        d.text((20, 272), "PLACEHOLDER - data dummy untuk development", fill="#b00020", font=font(13))
        img.save(OUT / fname, optimize=True)
        print("dibuat", OUT / fname)


if __name__ == "__main__":
    main()
