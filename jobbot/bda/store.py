"""SQLite memory of every BDA lead + its drafted email.

Mirrors jobbot/store.py conventions (own DB file, sqlite3.Row factory, a lock,
an init() that migrates). Dedupe is by Lead.key (email, else source_url, else
name+city) so re-running `bda find` never duplicates a real business. Status is
preserved across runs, so a lead you already marked 'sent' stays 'sent'.
"""

from __future__ import annotations

import csv
import sqlite3
import threading
from contextlib import closing
from pathlib import Path
from typing import Iterable

from ..config import DATA_DIR
from .models import Lead

DB_PATH = DATA_DIR / "bda_leads.db"

_SCHEMA = """
CREATE TABLE IF NOT EXISTS leads (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_key       TEXT NOT NULL UNIQUE,
    kind           TEXT,
    name           TEXT,
    business_type  TEXT,
    city           TEXT,
    country        TEXT,
    address        TEXT,
    email          TEXT,
    phone          TEXT,
    website        TEXT,
    has_website    INTEGER,
    source         TEXT,
    source_url     TEXT,
    lat            REAL,
    lon            REAL,
    why            TEXT,
    email_subject  TEXT,
    email_body     TEXT,
    status         TEXT,
    found_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads (status);
CREATE INDEX IF NOT EXISTS idx_leads_country ON leads (country);
"""

_LOCK = threading.Lock()


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


def init() -> None:
    with closing(_connect()) as conn:
        conn.executescript(_SCHEMA)
        conn.commit()


def _row_values(lead: Lead) -> dict:
    return {
        "lead_key": lead.key,
        "kind": lead.kind,
        "name": lead.name,
        "business_type": lead.business_type,
        "city": lead.city,
        "country": lead.country,
        "address": lead.address,
        "email": lead.email,
        "phone": lead.phone,
        "website": lead.website,
        "has_website": 1 if lead.has_website else 0,
        "source": lead.source,
        "source_url": lead.source_url,
        "lat": lead.lat,
        "lon": lead.lon,
        "why": lead.why,
        "email_subject": lead.email_subject,
        "email_body": lead.email_body,
        "status": lead.status,
        "found_at": lead.found_at,
    }


def upsert(lead: Lead) -> str:
    """Insert a new lead, or refresh a known one WITHOUT clobbering its status.

    Returns 'new' or 'existing'. A lead the user already marked sent/replied
    keeps that status; only the drafted email + facts are refreshed.
    """
    init()
    values = _row_values(lead)
    with _LOCK, closing(_connect()) as conn:
        existing = conn.execute(
            "SELECT status FROM leads WHERE lead_key=?", (lead.key,)
        ).fetchone()
        if existing is None:
            cols = ", ".join(values)
            marks = ",".join("?" for _ in values)
            conn.execute(
                f"INSERT INTO leads ({cols}) VALUES ({marks})",
                tuple(values.values()),
            )
            conn.commit()
            return "new"
        # Preserve a status the user advanced manually.
        keep = existing["status"]
        if keep in ("sent", "replied"):
            values["status"] = keep
        sets = ", ".join(f"{k}=?" for k in values if k != "lead_key")
        params = [v for k, v in values.items() if k != "lead_key"] + [lead.key]
        conn.execute(f"UPDATE leads SET {sets} WHERE lead_key=?", tuple(params))
        conn.commit()
        return "existing"


def upsert_all(leads: Iterable[Lead]) -> dict[str, int]:
    counts = {"new": 0, "existing": 0}
    for lead in leads:
        counts[upsert(lead)] += 1
    return counts


def set_status(lead_key: str, status: str) -> None:
    init()
    with _LOCK, closing(_connect()) as conn:
        conn.execute("UPDATE leads SET status=? WHERE lead_key=?", (status, lead_key))
        conn.commit()


def all_leads() -> list[sqlite3.Row]:
    init()
    with closing(_connect()) as conn:
        return conn.execute("SELECT * FROM leads ORDER BY id DESC").fetchall()


def stats() -> dict:
    """Return {total, by_status, by_country, by_kind} for summaries."""
    init()
    with closing(_connect()) as conn:
        total = int(conn.execute("SELECT COUNT(*) AS n FROM leads").fetchone()["n"])
        by_status = {
            r["status"]: int(r["n"])
            for r in conn.execute(
                "SELECT status, COUNT(*) AS n FROM leads GROUP BY status"
            ).fetchall()
        }
        by_country = {
            (r["country"] or "Unknown"): int(r["n"])
            for r in conn.execute(
                "SELECT country, COUNT(*) AS n FROM leads GROUP BY country"
            ).fetchall()
        }
        by_kind = {
            r["kind"]: int(r["n"])
            for r in conn.execute(
                "SELECT kind, COUNT(*) AS n FROM leads GROUP BY kind"
            ).fetchall()
        }
    return {
        "total": total,
        "by_status": by_status,
        "by_country": by_country,
        "by_kind": by_kind,
    }


_CSV_COLUMNS = [
    "kind", "name", "business_type", "city", "country", "address",
    "email", "phone", "website", "has_website", "source", "source_url",
    "why", "email_subject", "email_body", "status", "found_at",
]


def export_csv(path: str | Path | None = None) -> Path:
    """Write every lead to a CSV for the user to review/import."""
    out = Path(path) if path else (DATA_DIR / "bda_leads.csv")
    rows = all_leads()
    with open(out, "w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow([c.replace("_", " ").title() for c in _CSV_COLUMNS])
        for r in rows:
            writer.writerow([r[c] if c in r.keys() else "" for c in _CSV_COLUMNS])
    return out
