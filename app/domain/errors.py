class DomainError(Exception):
    """Aksi ditolak oleh aturan domain. Pesan ditampilkan ke IT."""


class ForbiddenActor(DomainError):
    pass


class GateBlocked(DomainError):
    def __init__(self, unmet: list[str]):
        self.unmet = unmet
        super().__init__("Belum bisa lanjut: " + "; ".join(unmet))
