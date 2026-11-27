import pytest

from app.attachments import decode_text, read_bytes, save_attachment, validate_upload
from app.domain.errors import DomainError

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 20


@pytest.mark.parametrize("name,data,msg", [
    ("x.exe", b"MZ", "tidak diizinkan"),
    ("x.png", b"bukan png", "tidak sesuai"),
    ("x.json", b"{rusak", "JSON"),
    ("x.txt", b"", "kosong"),
    ("x.log", b"\x00\x01\x02bin", "biner"),
])
def test_rejects(settings, name, data, msg):
    with pytest.raises(DomainError, match=msg):
        validate_upload(name, data, settings)


def test_size_limit(settings):
    settings.max_upload_mb = 1
    with pytest.raises(DomainError, match="1 MB"):
        validate_upload("a.txt", b"a" * (1024 * 1024 + 1), settings)


def test_utf16_log():
    assert decode_text("Event 1000".encode("utf-16")) == "Event 1000"


def test_save_and_read(session, case, settings):
    a = save_attachment(session, case, "C:\\fake\\shot.PNG", PNG, settings)
    assert a.mime == "image/png" and a.original_name == "shot.PNG"
    assert read_bytes(a, settings) == PNG
    assert a.stored_path.startswith(f"attachments/{case.id}/")
