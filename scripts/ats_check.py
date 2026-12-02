"""ATS check for each candidate's resume PDF.

    .venv/bin/python scripts/ats_check.py            # both candidates
    .venv/bin/python scripts/ats_check.py harshank

Two parts:
  1. Parse health  - what an ATS parser actually reads out of the PDF: text layer,
     contact details, standard section headings, no images/tables-only text, no
     ligature glyphs (fi/fl) or letter-spaced words that break keyword matching.
  2. Keyword match - the skills that real, currently open India postings for this
     candidate's roles ask for, and which of them the resume text contains.
     Missing keywords are only reported; nothing is ever added that the candidate
     does not actually have.
"""
from __future__ import annotations

import collections
import concurrent.futures as cf
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from jobbot import brain, matcher, sources  # noqa: E402
from jobbot.config import get_candidate, load_companies, load_profiles  # noqa: E402

SECTIONS = ("summary", "skills", "experience", "projects", "education")
LIGATURES = "\ufb00\ufb01\ufb02\ufb03\ufb04"
# vocabulary worth counting in job descriptions (word-boundary match)
VOCAB = sorted({v.strip() for v in brain.TECH_VOCAB if len(v.strip()) >= 2} | {
    "express.js", "rest apis", "restful", "microservices", "unit testing", "jest",
    "ci/cd", "agile", "scrum", "responsive", "rbac", "authentication", "context api",
    "html5", "css3", "es6", "material ui", "bootstrap", "sass", "webpack", "figma",
    "postman", "vercel", "firebase", "socket.io", "websocket", "oauth", "linux",
})


def pdf_text(path: str) -> tuple[str, dict]:
    try:
        import pypdf
    except ImportError:  # optional dependency, only for this checker
        sys.exit("pip install pypdf  (or: uv run --with pypdf python scripts/ats_check.py)")
    r = pypdf.PdfReader(path)
    text = "\n".join(p.extract_text() or "" for p in r.pages)
    info = {"pages": len(r.pages), "images": sum(len(p.images) for p in r.pages)}
    return text, info


def _has(text: str, kw: str) -> bool:
    k = re.escape(kw.lower()).replace(r"\ ", r"[\s\-]?")
    return re.search(rf"(?<![a-z0-9]){k}(?![a-z0-9])", text.lower()) is not None


def parse_health(cand: dict, text: str, info: dict) -> list[tuple[bool, str]]:
    low = text.lower()
    checks = [
        (len(text) > 1500, f"text layer readable ({len(text)} chars, {info['pages']} pages)"),
        (info["images"] == 0, f"no images ({info['images']})"),
        (cand["email"].lower() in low, "email present"),
        (re.sub(r"\D", "", cand["phone"])[-10:] in re.sub(r"\D", "", text), "phone present"),
        (cand["full_name"].split()[0].lower() in low, "name present"),
        ("linkedin.com/in/" in low, "LinkedIn URL present"),
    ]
    for s in SECTIONS:
        checks.append((s in low, f"section heading '{s}'"))
    lig = sum(text.count(c) for c in LIGATURES)
    checks.append((lig == 0, f"no ligature glyphs (found {lig}: 'ﬁ'/'ﬂ' break words like 'profile', 'workflow')"))
    spaced = re.findall(r"(?:\b[A-Z] ){4,}[A-Z]\b", text)
    checks.append((not spaced, "no letter-spaced words" + (f" (found {spaced[:2]})" if spaced else "")))
    return checks


def market_keywords(cand: dict, limit_boards: int | None = None) -> tuple[collections.Counter, int]:
    """Count VOCAB terms across currently open India postings that match this candidate."""
    cfg = load_companies()
    tasks = [("ashby", e["token"], e.get("name"), e.get("ai")) for e in cfg.get("ashby", [])]
    tasks += [("smartrecruiters", e["token"], e.get("name"), e.get("ai")) for e in cfg.get("smartrecruiters", [])]
    if limit_boards:
        tasks = tasks[:limit_boards]
    jobs = []
    with cf.ThreadPoolExecutor(48) as ex:
        futs = [ex.submit(sources.FETCHERS[s], t, n or t, bool(a)) for s, t, n, a in tasks]
        for f in cf.as_completed(futs):
            try:
                jobs.extend(f.result())
            except Exception:
                pass
    counts: collections.Counter = collections.Counter()
    n = 0
    for job in jobs:
        if matcher.classify_geo(job)[0] != matcher.GEO_INDIA:
            continue
        if matcher.score_job(job, cand).score < 50 or len(job.description or "") < 300:
            continue
        n += 1
        desc = job.description
        for kw in VOCAB:
            if _has(desc, kw):
                counts[kw] += 1
    return counts, n


def main() -> None:
    ids = sys.argv[1:] or [c["id"] for c in load_profiles()]
    for cid in ids:
        cand = get_candidate(cid)
        resume = cand["resume"]
        if not Path(resume).is_file():
            resume = str(ROOT / "data" / "resumes" / Path(resume).name)
        text, info = pdf_text(resume)
        print(f"\n===== {cand['full_name']}  ({Path(resume).name})")
        checks = parse_health(cand, text, info)
        for ok, msg in checks:
            print(f"  [{'OK ' if ok else 'FIX'}] {msg}")
        parse_score = round(100 * sum(ok for ok, _ in checks) / len(checks))
        counts, n = market_keywords(cand)
        top = [kw for kw, c in counts.most_common(40) if c >= max(2, n * 0.05)]
        have = [kw for kw in top if _has(text, kw)]
        miss = [kw for kw in top if not _has(text, kw)]
        weight = sum(counts[k] for k in top) or 1
        kw_score = round(100 * sum(counts[k] for k in have) / weight)
        print(f"  parse health : {parse_score}/100")
        print(f"  keyword match: {kw_score}/100 against {n} open India postings for this profile")
        print(f"  in resume    : {', '.join(have)}")
        print(f"  not in resume: {', '.join(f'{k} ({counts[k]})' for k in miss)}")
        print("  (only add a missing keyword if the candidate really has that skill)")


if __name__ == "__main__":
    main()
