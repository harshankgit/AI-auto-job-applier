"""Find REAL online freelance web-project listings.

These are gigs where someone is actively asking for a website or web app. We
read only public, legal feeds declared in config/bda.yaml -> gig_feeds:
    * RSS feeds (e.g. WeWorkRemotely) parsed with the stdlib XML parser.
    * JSON APIs (e.g. Remotive) parsed as JSON.
Each listing is kept only if its title/description matches one of the
gig_keywords (website, react, next.js, wordpress, ...), so we surface genuine
website-build work rather than unrelated postings.

Every gig keeps its real listing URL as source_url so it can be verified.
"""

from __future__ import annotations

import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any

from .models import Lead, KIND_GIG

_UA = "jobbot-ai-bda/1.0 (personal outreach research; contact harshankkanungo259@gmail.com)"


def _get(url: str, timeout: int = 40) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": _UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _strip_html(text: str) -> str:
    return re.sub(r"<[^>]+>", " ", text or "").replace("&amp;", "&").strip()


def _matches(text: str, keywords: list[str]) -> bool:
    low = (text or "").lower()
    return any(k.lower() in low for k in keywords)


def _parse_rss(raw: bytes, feed_name: str, keywords: list[str]) -> list[Lead]:
    out: list[Lead] = []
    try:
        root = ET.fromstring(raw)
    except Exception:
        return out
    for item in root.iter("item"):
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        desc = _strip_html(item.findtext("description") or "")
        if not title:
            continue
        if not _matches(f"{title} {desc}", keywords):
            continue
        out.append(Lead(
            kind=KIND_GIG,
            name=title,
            business_type="freelance gig",
            city="Remote",
            country="Online",
            source=feed_name,
            source_url=link,
            why=(desc[:240] or "Open web-development gig that matches your stack."),
        ))
    return out


def _parse_remotive(raw: bytes, feed_name: str, keywords: list[str]) -> list[Lead]:
    out: list[Lead] = []
    try:
        data = json.loads(raw)
    except Exception:
        return out
    for job in data.get("jobs", []) or []:
        title = (job.get("title") or "").strip()
        desc = _strip_html(job.get("description") or "")
        link = (job.get("url") or "").strip()
        company = (job.get("company_name") or "").strip()
        if not title:
            continue
        if not _matches(f"{title} {desc}", keywords):
            continue
        out.append(Lead(
            kind=KIND_GIG,
            name=f"{title}" + (f" @ {company}" if company else ""),
            business_type="freelance gig",
            city=(job.get("candidate_required_location") or "Remote").strip() or "Remote",
            country="Online",
            source=feed_name,
            source_url=link,
            why=(desc[:240] or "Open web-development gig that matches your stack."),
        ))
    return out


def find_gigs(cfg: dict[str, Any]) -> list[Lead]:
    """Return real freelance web-project leads from the configured feeds."""
    feeds = cfg.get("gig_feeds", []) or []
    keywords = cfg.get("gig_keywords", []) or ["website", "react", "next.js"]
    out: list[Lead] = []
    seen: set[str] = set()
    for feed in feeds:
        name = feed.get("name", "feed")
        url = feed.get("url", "")
        if not url:
            continue
        try:
            raw = _get(url)
        except Exception:
            continue
        if "remotive.com/api" in url:
            batch = _parse_remotive(raw, name, keywords)
        else:
            batch = _parse_rss(raw, name, keywords)
        for lead in batch:
            if lead.key in seen:
                continue
            seen.add(lead.key)
            out.append(lead)
    return out
