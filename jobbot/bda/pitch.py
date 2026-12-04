"""Draft a tailored outreach email for each lead.

The draft uses ONLY the lead's real facts (name, type, city, whether it has a
website) plus Harshank's own sender identity from config/bda.yaml. Businesses
get the "you have no site, let me build one" pitch; gigs get the "I can build
what you posted" pitch. Nothing is sent -- we only fill the templates.
"""

from __future__ import annotations

from typing import Any

from .models import Lead, KIND_GIG, STATUS_DRAFTED


def _short_tagline(tagline: str) -> str:
    # Lower-case the first letter so it reads naturally mid-sentence.
    t = (tagline or "web developer").strip().rstrip(".")
    return t[:1].lower() + t[1:] if t else "web developer"


def draft_email(lead: Lead, cfg: dict[str, Any]) -> Lead:
    """Fill the email template for one lead and set status to drafted."""
    sender = cfg.get("sender", {}) or {}
    sender_name = sender.get("name", "Harshank Kanungo")
    sender_phone = sender.get("phone", "")
    sender_portfolio = sender.get("portfolio", "")
    tagline_short = _short_tagline(sender.get("tagline", ""))

    if lead.kind == KIND_GIG:
        tmpl = cfg.get("gig_email", {}) or {}
        subject = tmpl.get("subject", "Available to build: {title}").format(title=lead.name)
        body = tmpl.get("body", "").format(
            title=lead.name,
            sender_name=sender_name,
            sender_tagline_short=tagline_short,
            sender_phone=sender_phone,
            sender_portfolio=sender_portfolio,
        )
    else:
        tmpl = cfg.get("email", {}) or {}
        business = lead.name or "your business"
        city = lead.city or "your city"
        subject = tmpl.get("subject", "A quick website idea for {business}").format(
            business=business, city=city,
        )
        body = tmpl.get("body", "").format(
            business=business,
            city=city,
            sender_name=sender_name,
            sender_tagline_short=tagline_short,
            sender_phone=sender_phone,
            sender_portfolio=sender_portfolio,
        )

    lead.email_subject = subject.strip()
    lead.email_body = body.strip()
    lead.status = STATUS_DRAFTED
    return lead


def draft_all(leads: list[Lead], cfg: dict[str, Any]) -> list[Lead]:
    return [draft_email(lead, cfg) for lead in leads]
