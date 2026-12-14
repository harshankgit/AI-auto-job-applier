"""Find REAL local businesses that need a website.

Primary source: OpenStreetMap Overpass API -- free, no key, works today. We
geocode each configured city with Nominatim, then query Overpass for the
business categories in config/bda.yaml within the search radius. A business is
kept as a lead only when it has NO website (or only a social-only link), which
is exactly the opportunity: "you have no site, let me build one".

Optional richer source: Google Places. Left off unless you paste an API key in
config/bda.yaml -> google_places.api_key. When present, a text search per city
adds more leads (and often a phone + rating), still keeping only no-website
businesses.

Every lead carries a source_url (an OpenStreetMap or Google Maps link) so you
can open it and confirm the business is real before emailing.
"""

from __future__ import annotations

import time
import urllib.parse
import urllib.request
import json
from typing import Any

from .models import Lead, KIND_BUSINESS

_NOMINATIM = "https://nominatim.openstreetmap.org/search"
_OVERPASS_MIRRORS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
"https://overpass.osm.ch/api/interpreter",
"https://overpass.kumi.systems/api/interpreter",
)
_UA = "jobbot-ai-bda/1.0 (personal outreach research; contact harshankkanungo259@gmail.com)"

# Social-only links don't count as a real website -> still a lead.
_SOCIAL = ("facebook.", "instagram.", "linktr.ee", "wa.me", "m.me", "twitter.", "x.com", "zomato.", "swiggy.")

# Map config category names to OSM tag filters (key, value).
_CATEGORY_TAGS: dict[str, tuple[str, str]] = {
    "cafe": ("amenity", "cafe"),
    "restaurant": ("amenity", "restaurant"),
    "bakery": ("shop", "bakery"),
    "bar": ("amenity", "bar"),
    "fast_food": ("amenity", "fast_food"),
    "clothes": ("shop", "clothes"),
    "shoes": ("shop", "shoes"),
    "jewelry": ("shop", "jewelry"),
    "beauty": ("shop", "beauty"),
    "hairdresser": ("shop", "hairdresser"),
    "gym": ("leisure", "fitness_centre"),
    "florist": ("shop", "florist"),
    "furniture": ("shop", "furniture"),
    "electronics": ("shop", "electronics"),
}


def _get(url: str, timeout: int = 40) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": _UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _post(url: str, data: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(
        url, data=data.encode("utf-8"),
        headers={
            "User-Agent": _UA,
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def geocode(city: str, timeout: int = 40) -> tuple[float, float] | None:
    """City name -> (lat, lon) via Nominatim. Returns None on failure."""
    q = urllib.parse.urlencode({"q": city, "format": "json", "limit": 1})
    try:
        raw = _get(f"{_NOMINATIM}?{q}", timeout=timeout)
        arr = json.loads(raw)
        if arr:
            return float(arr[0]["lat"]), float(arr[0]["lon"])
    except Exception:
        return None
    return None


def _is_real_website(url: str) -> bool:
    u = (url or "").strip().lower()
    if not u:
        return False
    if any(s in u for s in _SOCIAL):
        return False
    return u.startswith("http") or "." in u


def _weak_reason(tags: dict[str, str]) -> str | None:
    """Return a lead reason if this business needs a website, else None."""
    site = tags.get("website") or tags.get("contact:website") or tags.get("url") or ""
    if not site:
        return "No website found -- a simple site would help customers find them online."
    if not _is_real_website(site):
        return "Only a social-media link, no real website -- a proper site would look far more credible."
    return None


def _overpass_query(lat: float, lon: float, radius_m: int, categories: list[str]) -> str:
    # Group categories by OSM key so we emit ONE compact `nwr` clause per key
    # (e.g. shop~"^(bakery|clothes|...)$") instead of 16+ node/way clauses.
    # Heavy multi-clause queries reliably time out on the public endpoint.
    by_key: dict[str, list[str]] = {}
    for cat in categories:
        tag = _CATEGORY_TAGS.get(cat)
        if not tag:
            continue
        k, v = tag
        by_key.setdefault(k, []).append(v)
    parts = []
    for k, vals in by_key.items():
        uniq = sorted(set(vals))
        alt = "|".join(uniq)
        parts.append(f'nwr["{k}"~"^({alt})$"]["name"](around:{radius_m},{lat},{lon});')
    body = "\n".join(parts)
    return f"[out:json][timeout:50];\n({body}\n);\nout center tags;"


def _country_of(city: str) -> str:
    low = city.lower()
    if "united kingdom" in low or ", uk" in low or low.endswith("uk"):
        return "United Kingdom"
    if "india" in low:
        return "India"
    # best-effort: last comma segment
    return city.split(",")[-1].strip() or ""


def find_businesses_osm(city: str, categories: list[str], radius_m: int,
                        limit: int) -> list[Lead]:
    """Real no-website businesses in `city` via OpenStreetMap. Never fabricates."""
    coords = geocode(city)
    if not coords:
        return []
    lat, lon = coords
    query = _overpass_query(lat, lon, radius_m, categories)
    out_query = urllib.parse.urlencode({"data": query})
    payload = None
    for endpoint in _OVERPASS_MIRRORS:
        for attempt in range(2):
            try:
                # Overpass is far more reliable over POST than GET here:
                # GET often returns HTTP 406 / error pages on the public
                # mirrors, whereas POST (with Accept: application/json)
                # returns thousands of elements.
                raw = _post(endpoint, out_query, timeout=60)
                if not raw[:1] == b"{":
                    # Non-JSON body == error page (mirror backend down).
                    raise ValueError("non-json overpass response")
                cand = json.loads(raw)
                if cand.get("elements"):
                    payload = cand
                    break
                # 200 but empty: keep this as a last-resort fallback, but
                # keep trying other mirrors in case this one is stale.
                if payload is None:
                    payload = cand
            except Exception:
                # Fail fast: a broken mirror answers (or errors) in <1s;
                # only pause briefly before a second attempt on the SAME mirror.
                if attempt == 0:
                    time.sleep(0.8)
                continue
        if payload and payload.get("elements"):
            break
    if not payload:
        return []
    country = _country_of(city)
    out: list[Lead] = []
    seen: set[str] = set()
    for el in payload.get("elements", []):
        tags: dict[str, str] = el.get("tags", {}) or {}
        name = (tags.get("name") or "").strip()
        if not name:
            continue
        reason = _weak_reason(tags)
        if reason is None:
            continue  # already has a real website -> not an opportunity
        btype = (tags.get("amenity") or tags.get("shop") or tags.get("leisure") or "").strip()
        email = (tags.get("email") or tags.get("contact:email") or "").strip()
        phone = (tags.get("phone") or tags.get("contact:phone") or tags.get("contact:mobile") or "").strip()
        site = (tags.get("website") or tags.get("contact:website") or tags.get("url") or "").strip()
        addr_bits = [tags.get("addr:housenumber"), tags.get("addr:street"),
                     tags.get("addr:suburb"), tags.get("addr:city")]
        address = ", ".join(b for b in addr_bits if b)
        osm_id = el.get("id")
        osm_type = el.get("type", "node")
        source_url = f"https://www.openstreetmap.org/{osm_type}/{osm_id}" if osm_id else ""
        lead = Lead(
            kind=KIND_BUSINESS,
            name=name,
            business_type=btype,
            city=city.split(",")[0].strip(),
            country=country,
            address=address,
            email=email,
            phone=phone,
            website=site,
            has_website=bool(site),
            source="openstreetmap",
            source_url=source_url,
            lat=float(el.get("lat") or (el.get("center", {}) or {}).get("lat") or 0.0),
            lon=float(el.get("lon") or (el.get("center", {}) or {}).get("lon") or 0.0),
            why=reason,
        )
        if lead.key in seen:
            continue
        seen.add(lead.key)
        out.append(lead)
        if len(out) >= limit:
            break
    return out


def find_businesses_places(city: str, api_key: str, queries: list[str],
                           limit: int) -> list[Lead]:
    """Richer leads via Google Places Text Search (only when a key is set).

    We fetch place details to read the website field, and keep only places with
    no website -- same opportunity rule as OSM.
    """
    if not api_key:
        return []
    country = _country_of(city)
    out: list[Lead] = []
    seen: set[str] = set()
    search = "https://maps.googleapis.com/maps/api/place/textsearch/json"
    details = "https://maps.googleapis.com/maps/api/place/details/json"
    for q in queries:
        params = urllib.parse.urlencode({"query": f"{q} in {city}", "key": api_key})
        try:
            data = json.loads(_get(f"{search}?{params}"))
        except Exception:
            continue
        for res in data.get("results", []):
            pid = res.get("place_id")
            name = (res.get("name") or "").strip()
            if not pid or not name:
                continue
            dparams = urllib.parse.urlencode({
                "place_id": pid,
                "fields": "name,website,formatted_phone_number,formatted_address,url",
                "key": api_key,
            })
            try:
                det = json.loads(_get(f"{details}?{dparams}")).get("result", {})
            except Exception:
                det = {}
            site = (det.get("website") or "").strip()
            if site and _is_real_website(site):
                continue  # has a real site -> skip
            lead = Lead(
                kind=KIND_BUSINESS,
                name=name,
                business_type=q,
                city=city.split(",")[0].strip(),
                country=country,
                address=(det.get("formatted_address") or res.get("formatted_address") or "").strip(),
                email="",
                phone=(det.get("formatted_phone_number") or "").strip(),
                website=site,
                has_website=bool(site),
                source="google_places",
                source_url=(det.get("url") or f"https://www.google.com/maps/place/?q=place_id:{pid}"),
                why="No website on their Google listing -- a site would capture customers who search online.",
            )
            if lead.key in seen:
                continue
            seen.add(lead.key)
            out.append(lead)
            if len(out) >= limit:
                return out
        time.sleep(0.2)
    return out


def find_businesses(cfg: dict[str, Any]) -> list[Lead]:
    """Walk every configured city and return deduped real business leads."""
    cities_cfg = cfg.get("cities", {}) or {}
    cities: list[str] = []
    for group in ("india", "uk"):
        cities.extend(cities_cfg.get(group, []) or [])
    categories = cfg.get("categories", []) or []
    radius = int(cfg.get("search_radius_m", 6000))
    per_city = int(cfg.get("max_per_city", 40))
    places_cfg = cfg.get("google_places", {}) or {}
    api_key = (places_cfg.get("api_key") or "").strip()
    queries = places_cfg.get("queries", []) or []

    all_leads: list[Lead] = []
    seen: set[str] = set()
    for city in cities:
        batch = find_businesses_osm(city, categories, radius, per_city)
        if api_key:
            batch += find_businesses_places(city, api_key, queries, per_city)
        for lead in batch:
            if lead.key in seen:
                continue
            seen.add(lead.key)
            all_leads.append(lead)
        time.sleep(1.0)  # be polite to the free OSM endpoints
    return all_leads
