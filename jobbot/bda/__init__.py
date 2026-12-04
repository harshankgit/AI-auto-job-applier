"""AI BDA -- Business Development Agent.

Finds REAL businesses and online web-dev gigs that need a website, then DRAFTS
a tailored outreach email for each. Nothing is ever sent automatically: every
email is a draft Harshank reviews and sends himself from his own Gmail.

Modules:
    leads  -- find real local businesses (OpenStreetMap, + Google Places if a key is set)
    gigs   -- find real freelance web-project listings (public RSS/JSON feeds)
    pitch  -- draft a tailored outreach email per lead from its real facts
    store  -- sqlite memory of leads + drafted emails + status, with CSV export
"""

from __future__ import annotations

from .models import Lead

__all__ = ["Lead"]
