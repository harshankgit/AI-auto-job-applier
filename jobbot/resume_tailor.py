"""Per-JD resume tailoring.

For each job, read the job description (JD), score the candidate's REAL
resume facts against it, reorder/emphasize the matching skills and projects,
and write a tailored PDF. NOTHING is invented: every line comes from
config/resume_facts.yaml, which is extracted verbatim from the candidate's
real resume. The tailor only changes ordering, emphasis and the summary's
opening line (to echo the target role title).
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from .config import CONFIG_DIR, DATA_DIR, _load

TAILORED_DIR = DATA_DIR / "resumes" / "tailored"

_WORD = re.compile(r"[a-zA-Z0-9+.#]+")
# Common JD words that are not real skill signals.
_STOP = {
    "the", "and", "for", "with", "you", "your", "our", "are", "will", "have",
    "this", "that", "from", "work", "team", "role", "job", "about", "we", "a",
    "to", "of", "in", "on", "as", "is", "be", "or", "an", "at", "by", "it",
    "experience", "years", "year", "developer", "engineer", "software", "build",
    "building", "strong", "good", "excellent", "ability", "skills", "knowledge",
    "requirements", "responsibilities", "plus", "etc", "including", "across",
}


def _facts() -> dict[str, Any]:
    return _load("resume_facts.yaml")


def facts_for(cid: str) -> dict[str, Any] | None:
    """Real resume facts for a candidate id, or None if not captured."""
    return _facts().get((cid or "").lower().strip())


def _tokens(text: str) -> set[str]:
    out: set[str] = set()
    for m in _WORD.finditer((text or "").lower()):
        w = m.group(0)
        if len(w) >= 2 and w not in _STOP:
            out.add(w)
    return out


def _overlap(item_text: str, jd_tokens: set[str]) -> int:
    """How many JD tokens this item's text matches (by whole token)."""
    return len(_tokens(item_text) & jd_tokens)


def _rank(items: list[Any], text_of, jd_tokens: set[str]) -> list[Any]:
    """Stable sort: JD-matching items first, original order preserved on ties."""
    scored = [(-_overlap(text_of(it), jd_tokens), i, it) for i, it in enumerate(items)]
    scored.sort(key=lambda t: (t[0], t[1]))
    return [it for _, _, it in scored]


def _matched_skills(skills: dict[str, list[str]], jd_tokens: set[str]) -> list[str]:
    hits: list[str] = []
    for group in skills.values():
        for skill in group:
            if _tokens(skill) & jd_tokens and skill not in hits:
                hits.append(skill)
    return hits


def _slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return s[:40] or "job"


def tailor_resume(identity, job) -> tuple[str, str]:
    """Build a JD-tailored PDF for this candidate+job.

    Returns (pdf_path, highlights_text). On any failure (no facts, no fpdf2,
    empty JD) returns ("", "") so the caller falls back to the base resume.
    """
    cid = getattr(identity, "id", "") or ""
    facts = facts_for(cid)
    jd = (getattr(job, "description", "") or "").strip()
    if not facts:
        return "", ""

    jd_tokens = _tokens(jd)
    title = (getattr(job, "title", "") or "").strip()
    company = (getattr(job, "company", "") or "").strip()
    # Role title tokens always count as JD signal (short JDs / missing JD).
    jd_tokens |= _tokens(title)

    matched = _matched_skills(facts.get("skills", {}), jd_tokens)

    # Reorder projects + experience so JD-matching ones lead.
    projects = facts.get("projects", []) or []
    experience = facts.get("experience", []) or []
    ranked_projects = _rank(
        projects, lambda p: f"{p.get('name','')} {' '.join(p.get('tech',[]))} {' '.join(p.get('bullets',[]))}", jd_tokens
    )
    ranked_experience = _rank(
        experience, lambda e: f"{e.get('role','')} {' '.join(e.get('tech',[]))} {' '.join(e.get('bullets',[]))}", jd_tokens
    )

    highlights = _highlights_text(matched, ranked_projects, title)
    pdf_path = _write_pdf(cid, facts, matched, ranked_projects, ranked_experience, title, company, job)
    return pdf_path, highlights


def _highlights_text(matched: list[str], ranked_projects: list[Any], title: str) -> str:
    lead_skills = ", ".join(matched[:6]) if matched else "core MERN stack"
    lead_proj = ranked_projects[0].get("name", "").split(" - ")[0] if ranked_projects else ""
    role = title or "this role"
    tail = f"; led with project: {lead_proj}" if lead_proj else ""
    return f"Tailored for {role} - emphasized {lead_skills}{tail}"


def _reorder_skill_groups(skills: dict[str, list[str]], jd_tokens: set[str]) -> dict[str, list[str]]:
    """Within each group, put JD-matching skills first (real facts only)."""
    out: dict[str, list[str]] = {}
    for group, items in skills.items():
        out[group] = _rank(list(items), lambda s: s, jd_tokens)
    return out


def _write_pdf(cid, facts, matched, projects, experience, title, company, job) -> str:
    try:
        from fpdf import FPDF  # fpdf2
    except Exception:
        return ""

    jd_tokens = _tokens((getattr(job, "description", "") or "")) | _tokens(title)
    skills = _reorder_skill_groups(facts.get("skills", {}), jd_tokens)
    contact = facts.get("contact", {})

    TAILORED_DIR.mkdir(parents=True, exist_ok=True)
    jid = getattr(job, "job_id", "") or _slug(title)
    out = TAILORED_DIR / f"{cid}-{_slug(company)}-{_slug(str(jid))}.pdf"

    pdf = FPDF(format="A4")
    pdf.set_margins(14, 12, 14)
    pdf.set_auto_page_break(auto=True, margin=12)
    pdf.add_page()

    def line(txt: str, size=10, style="", gap=5, color=(30, 30, 30)):
        pdf.set_font("Helvetica", style, size)
        pdf.set_text_color(*color)
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(pdf.epw, gap, _ascii(txt))

    def rule():
        pdf.ln(1)
        y = pdf.get_y()
        pdf.set_draw_color(180, 180, 180)
        pdf.line(14, y, 196, y)
        pdf.ln(2)

    name = _name_of(cid, facts)
    line(name, size=17, style="B", gap=7)
    line(facts.get("title", ""), size=10, style="", gap=5, color=(90, 90, 90))
    contact_bits = [contact.get("location", ""), contact.get("phone", ""), contact.get("email", ""),
                    contact.get("linkedin", ""), contact.get("github", "")]
    line(" | ".join([c for c in contact_bits if c]), size=8, color=(110, 110, 110), gap=4)
    rule()

    # Summary: opening line echoes the target role (still only real facts after).
    line("SUMMARY", size=10, style="B", gap=5, color=(20, 20, 90))
    summary = facts.get("summary", "").strip()
    if title:
        summary = f"Targeting {title}" + (f" at {company}" if company else "") + ". " + summary
    line(summary, size=9, gap=4)
    pdf.ln(1)

    if matched:
        line("MOST RELEVANT TO THIS ROLE", size=10, style="B", gap=5, color=(20, 20, 90))
        line(", ".join(matched[:12]), size=9, gap=4, color=(20, 90, 20))
        pdf.ln(1)

    line("SKILLS", size=10, style="B", gap=5, color=(20, 20, 90))
    for group, items in skills.items():
        pdf.set_font("Helvetica", "B", 9)
        pdf.set_text_color(40, 40, 40)
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(pdf.epw, 4, _ascii(f"{group}: ") + _ascii(", ".join(items)))
    pdf.ln(1)

    line("EXPERIENCE", size=10, style="B", gap=5, color=(20, 20, 90))
    for e in experience:
        line(f"{e.get('role','')} - {e.get('company','')}", size=9, style="B", gap=4)
        line(e.get("dates", ""), size=8, color=(120, 120, 120), gap=4)
        for b in e.get("bullets", []):
            line(f"- {b}", size=9, gap=4)
        pdf.ln(1)

    line("PROJECTS", size=10, style="B", gap=5, color=(20, 20, 90))
    for p in projects:
        line(p.get("name", ""), size=9, style="B", gap=4)
        if p.get("tech"):
            line("Tech: " + ", ".join(p.get("tech", [])), size=8, color=(120, 120, 120), gap=4)
        for b in p.get("bullets", []):
            line(f"- {b}", size=9, gap=4)
        pdf.ln(1)

    line("EDUCATION", size=10, style="B", gap=5, color=(20, 20, 90))
    line(facts.get("education", ""), size=9, gap=4)
    if facts.get("certifications"):
        line("Certifications: " + "; ".join(facts["certifications"]), size=8, gap=4, color=(90, 90, 90))
    if facts.get("languages"):
        line("Languages: " + ", ".join(facts["languages"]), size=8, gap=4, color=(90, 90, 90))

    pdf.output(str(out))
    return str(out)


def _name_of(cid: str, facts: dict) -> str:
    # Pull real name from profiles, fall back to a title-cased id.
    try:
        from .config import get_candidate
        c = get_candidate(cid)
        n = (c.get("full_name") or c.get("name") or "").strip()
        if n:
            return n
    except Exception:
        pass
    return cid.replace("-", " ").title()


def _ascii(text: str) -> str:
    """fpdf core fonts are latin-1 only; replace smart punctuation."""
    if not text:
        return ""
    repl = {"\u2013": "-", "\u2014": "-", "\u2018": "'", "\u2019": "'",
            "\u201c": '"', "\u201d": '"', "\u2192": "->", "\u2022": "-", "\u2026": "..."}
    for k, v in repl.items():
        text = text.replace(k, v)
    return text.encode("latin-1", "replace").decode("latin-1")
