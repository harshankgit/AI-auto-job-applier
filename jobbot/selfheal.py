"""Self-healing agents: find recent failures and fix what can be fixed automatically.

Run by `python -m jobbot.cli selfheal` (also called at the end of every apply run
and by the GitHub runner).  It is fully deterministic and offline - no LLM, no
network, no token.

Agents
------
* ``answers_agent``    - reads FAILED_VALIDATION rows whose detail says
  "required questions we have no resume fact or confirmed answer for: X",
  re-resolves each label from the resume/profile/brain and, when a grounded
  value exists, stores it with ``learn.teach`` so the next run answers it.
  Labels that still cannot be answered are collected in
  ``data/selfheal_open_questions.json`` for a human.
* ``quarantine_agent`` - companies with many recent failures and no success are
  parked in ``data/quarantine.json`` for a few hours so a broken form cannot
  burn the whole run again and again.
* ``source_agent``     - an ATS source failing almost everything in the last
  hours is parked for a couple of hours (same file).
* ``health_agent``     - sanity checks: profiles load, resume files exist, git
  remote has no embedded credentials / token.
* ``report_agent``     - writes ``data/selfheal_report.json``.
"""
from __future__ import annotations

import json
import re
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path

from . import forms, learn
from .config import DATA_DIR, load_answers, load_profiles
from .identity import Identity
from .models import Job

DB_PATH = DATA_DIR / "applications.db"
QUARANTINE_PATH = DATA_DIR / "quarantine.json"
REPORT_PATH = DATA_DIR / "selfheal_report.json"
OPEN_PATH = DATA_DIR / "selfheal_open_questions.json"

FAIL_STATUSES = ("FAILED_VALIDATION", "ERROR", "CAPTCHA_BLOCKED")
QUESTION_NEEDLE = "confirmed answer for:"
ANSWER_WINDOW_H = 72        # look back for unanswered questions
QUARANTINE_WINDOW_H = 24    # failure window per company
QUARANTINE_FAILS = 4        # >= fails with 0 submits -> quarantine company
QUARANTINE_HOURS = 12       # company quarantine duration
SOURCE_WINDOW_H = 6         # failure window per ATS source
SOURCE_MIN_ATTEMPTS = 15    # only judge a source with enough attempts
SOURCE_FAIL_RATIO = 0.85    # >= share of failures with 0 submits -> quarantine
SOURCE_QUARANTINE_HOURS = 6
MAX_TEACH_PER_RUN = 20


def _now() -> float:
    return time.time()


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _rows(hours: int) -> list[sqlite3.Row]:
    since = time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(_now() - hours * 3600))
    try:
        conn = sqlite3.connect(str(DB_PATH), timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            return conn.execute(
                "SELECT candidate_name, status, detail, company_token, source, applied_at "
                "FROM attempts WHERE applied_at >= ?", (since,)).fetchall()
        finally:
            conn.close()
    except Exception:
        return []


def _identities() -> dict[str, Identity]:
    out: dict[str, Identity] = {}
    for prof in load_profiles():
        try:
            out[str(prof.get("id")).lower()] = Identity(prof)
        except Exception:
            continue
    return out


def _cid_of(name: str, identities: dict[str, Identity]) -> str:
    low = (name or "").strip().lower()
    if low in identities:
        return low
    for cid, ident in identities.items():
        if ident.full_name.lower() == low:
            return cid
    return low


# ------------------------------------------------------------------ agents
def answers_agent(identities: dict[str, Identity], dry_run: bool = False) -> dict:
    """Auto-answer questions that blocked a required field."""
    answers = load_answers() or {}
    taught: list[dict] = []
    open_qs: dict[str, dict] = {}
    job = Job(source="", company="", company_token="", job_id="", title="", location="",
              url="", apply_url="")
    seen: set[tuple[str, str]] = set()
    for row in _rows(ANSWER_WINDOW_H):
        if row["status"] not in ("FAILED_VALIDATION", "FAILED"):
            continue
        detail = row["detail"] or ""
        if QUESTION_NEEDLE not in detail:
            continue
        cid = _cid_of(row["candidate_name"], identities)
        ident = identities.get(cid)
        if not ident:
            continue
        rest = detail.split(QUESTION_NEEDLE, 1)[1]
        labels = [p.strip(" ;") for p in re.split(r",\s*|\s*;\s*", rest) if p and p.strip(" ;")]
        labels = labels or [rest.strip()]
        for label in labels:
            key = (cid, learn.norm(label))
            if not learn.norm(label) or key in seen:
                continue
            seen.add(key)
            if len(label) < 4 or forms.is_eeo(label):
                continue
            value = None
            try:
                value, reason = forms.resolve_value(label, "", ident, answers, job, None)
            except Exception as exc:
                reason = f"error: {exc}"
            if value and str(value).strip():
                if not dry_run and len(taught) < MAX_TEACH_PER_RUN:
                    try:
                        learn.teach(cid, label, str(value).strip())
                    except Exception:
                        pass
                taught.append({"candidate": cid, "label": label, "answer": str(value).strip(),
                               "why": str(reason or "")[:120]})
            else:
                rec = open_qs.setdefault(label, {"count": 0, "candidates": [], "why": str(reason or "")[:160]})
                rec["count"] += 1
                if cid not in rec["candidates"]:
                    rec["candidates"].append(cid)
    if open_qs and not dry_run:
        try:
            OPEN_PATH.write_text(json.dumps(open_qs, indent=1)[:80000])
        except Exception:
            pass
    return {"taught": taught, "open_questions": len(open_qs)}


def _read_quarantine() -> dict:
    try:
        data = json.loads(QUARANTINE_PATH.read_text())
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    return {"companies": {}, "sources": {}}


def _write_quarantine(data: dict, dry_run: bool) -> None:
    if dry_run:
        return
    try:
        QUARANTINE_PATH.write_text(json.dumps(data, indent=1, sort_keys=True))
    except Exception:
        pass


def quarantined() -> dict[str, set[str]]:
    """Currently-parked company tokens / ATS sources (used by the applier)."""
    data = _read_quarantine()
    now = _now()
    comp = {str(k).lower() for k, v in (data.get("companies") or {}).items()
            if isinstance(v, dict) and float(v.get("until_ts") or 0) > now}
    srcs = {str(k).lower() for k, v in (data.get("sources") or {}).items()
            if isinstance(v, dict) and float(v.get("until_ts") or 0) > now}
    return {"companies": comp, "sources": srcs}


def quarantine_agent(dry_run: bool = False) -> dict:
    data = _read_quarantine()
    now = _now()
    comp = {k: v for k, v in (data.get("companies") or {}).items()
            if isinstance(v, dict) and float(v.get("until_ts") or 0) > now}
    srcs = {k: v for k, v in (data.get("sources") or {}).items()
            if isinstance(v, dict) and float(v.get("until_ts") or 0) > now}
    # --- companies
    fails: dict[str, int] = {}
    subs: dict[str, int] = {}
    for row in _rows(QUARANTINE_WINDOW_H):
        tok = (row["company_token"] or "").strip().lower()
        if not tok:
            continue
        if row["status"] in FAIL_STATUSES:
            fails[tok] = fails.get(tok, 0) + 1
        elif row["status"] == "SUBMITTED":
            subs[tok] = subs.get(tok, 0) + 1
    added_c: list[str] = []
    for tok, n in fails.items():
        if n >= QUARANTINE_FAILS and subs.get(tok, 0) == 0 and tok not in comp:
            comp[tok] = {"until_ts": now + QUARANTINE_HOURS * 3600, "until": _iso(now + QUARANTINE_HOURS * 3600),
                         "reason": f"{n} failures, 0 submits in {QUARANTINE_WINDOW_H}h"}
            added_c.append(tok)
    # --- sources
    sfails: dict[str, int] = {}
    ssubs: dict[str, int] = {}
    stot: dict[str, int] = {}
    for row in _rows(SOURCE_WINDOW_H):
        src = (row["source"] or "").strip().lower()
        if not src:
            continue
        stot[src] = stot.get(src, 0) + 1
        if row["status"] in FAIL_STATUSES:
            sfails[src] = sfails.get(src, 0) + 1
        elif row["status"] == "SUBMITTED":
            ssubs[src] = ssubs.get(src, 0) + 1
    added_s: list[str] = []
    for src, n in sfails.items():
        total = stot.get(src, 0)
        if total >= SOURCE_MIN_ATTEMPTS and ssubs.get(src, 0) == 0 and n / max(1, total) >= SOURCE_FAIL_RATIO \
                and src not in srcs:
            srcs[src] = {"until_ts": now + SOURCE_QUARANTINE_HOURS * 3600,
                         "until": _iso(now + SOURCE_QUARANTINE_HOURS * 3600),
                         "reason": f"{n}/{total} failures, 0 submits in {SOURCE_WINDOW_H}h"}
            added_s.append(src)
    _write_quarantine({"companies": comp, "sources": srcs}, dry_run)
    return {"companies_quarantined": added_c, "sources_quarantined": added_s,
            "active_companies": len(comp), "active_sources": len(srcs)}


def health_agent(identities: dict[str, Identity]) -> dict:
    warnings: list[str] = []
    for cid, ident in identities.items():
        try:
            ident._verify()
        except Exception as exc:
            warnings.append(f"{cid}: profile/resume check failed: {exc}")
        try:
            if not Path(ident.resume).is_file():
                warnings.append(f"{cid}: resume file missing: {ident.resume}")
        except Exception:
            pass
    # git remote must never embed a token/userinfo again
    try:
        cfg = (Path(__file__).resolve().parent.parent / ".git" / "config").read_text()
        for line in cfg.splitlines():
            low = line.strip().lower()
            if "url =" in low and "@github.com" in low and ("http" in low):
                warnings.append("git origin URL embeds credentials - use a plain https URL (keychain)")
    except Exception:
        pass
    return {"warnings": warnings}


AGENTS = (
    ("answers_agent", lambda ids, dry: answers_agent(ids, dry)),
    ("quarantine_agent", lambda ids, dry: quarantine_agent(dry)),
    ("health_agent", lambda ids, dry: health_agent(ids)),
)


def run_all(dry_run: bool = False) -> dict:
    identities = _identities()
    report: dict = {"at": _iso(_now()), "dry_run": bool(dry_run), "agents": {}}
    for name, fn in AGENTS:
        try:
            report["agents"][name] = fn(identities, dry_run)
        except Exception as exc:  # one bad agent must never stop the others
            report["agents"][name] = {"error": str(exc)}
    if not dry_run:
        try:
            REPORT_PATH.write_text(json.dumps(report, indent=1)[:200000])
        except Exception:
            pass
    return report


def summary(report: dict) -> str:
    lines = [f"selfheal @ {report.get('at')} (dry_run={report.get('dry_run')})"]
    for name, out in (report.get("agents") or {}).items():
        if isinstance(out, dict) and out.get("error"):
            lines.append(f"  {name}: ERROR {out['error']}")
            continue
        if name == "answers_agent":
            lines.append(f"  {name}: taught {len(out.get('taught') or [])}, open questions {out.get('open_questions')}")
            for t in (out.get("taught") or [])[:10]:
                lines.append(f"    + {t['candidate']}: {t['label'][:70]} -> {t['answer'][:60]}")
        elif name == "quarantine_agent":
            lines.append(f"  {name}: companies+{out.get('companies_quarantined')} sources+{out.get('sources_quarantined')}")
        elif name == "health_agent":
            ws = out.get("warnings") or []
            lines.append(f"  {name}: {len(ws)} warning(s)")
            for w in ws:
                lines.append(f"    ! {w}")
        else:
            lines.append(f"  {name}: ok")
    return "\n".join(lines)
