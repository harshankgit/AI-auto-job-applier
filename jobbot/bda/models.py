"""Data model for one BDA lead (a potential website client or a gig listing)."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone


# Lead kinds.
KIND_BUSINESS = "business"   # a local shop/cafe/etc with no/weak website
KIND_GIG = "gig"             # an online freelance web-project listing

# Lead statuses (lifecycle).
STATUS_FOUND = "found"       # discovered, no email drafted yet
STATUS_DRAFTED = "drafted"   # outreach email drafted, ready for review
STATUS_SENT = "sent"         # user marked it sent (manual)
STATUS_REPLIED = "replied"   # user marked a reply received


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


@dataclass
class Lead:
    """One real outreach target. Only real, publicly-sourced facts live here."""

    kind: str = KIND_BUSINESS
    name: str = ""                 # business name or gig title
    business_type: str = ""        # cafe / restaurant / shop ... (business kind)
    city: str = ""
    country: str = ""              # "India" / "United Kingdom" / ...
    address: str = ""
    email: str = ""                # contact email if the source exposed one
    phone: str = ""
    website: str = ""              # existing site (often empty -> that's the opportunity)
    has_website: bool = False
    source: str = ""               # "openstreetmap" / "google_places" / feed name
    source_url: str = ""           # map/listing URL so the user can verify it is real
    lat: float = 0.0
    lon: float = 0.0
    why: str = ""                  # plain-language reason this is a lead
    # Drafted outreach (filled by pitch.py):
    email_subject: str = ""
    email_body: str = ""
    status: str = STATUS_FOUND
    found_at: str = field(default_factory=_now)

    @property
    def key(self) -> str:
        """Stable dedupe key: prefer email, else source_url, else name+city."""
        basis = (self.email or self.source_url or f"{self.name}|{self.city}").strip().lower()
        return hashlib.sha1(basis.encode("utf-8")).hexdigest()[:16]

    def to_dict(self) -> dict:
        d = asdict(self)
        d["key"] = self.key
        return d
