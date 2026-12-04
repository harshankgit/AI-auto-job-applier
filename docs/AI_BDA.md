# AI BDA — Business Development Agent

The **AI BDA** finds real clients who need a website, then drafts a personalised
outreach email for each one. It is built for Harshank to grow his web-development
business: it does the finding and the writing; **he reviews and sends**.

> **Two hard guarantees**
> 1. **Real leads only.** Every lead is a real business or a real freelance
>    listing pulled from a public source. Nothing is invented or faked.
> 2. **Draft only.** The agent never sends an email and holds no mail
>    credentials. Every email is a draft for Harshank to review and send by hand
>    from his own Gmail.

---

## What it produces

For every lead the agent records:

- The **business / project** (name, type, city, country, address when known).
- **Contact details** it legitimately found (website, phone, email).
- **Why they need a site** — e.g. "No website found" or "Only a social-media
  page, no real website".
- A **ready-to-send outreach email** (subject + body), personalised to that
  business and signed by Harshank.
- A **status** you can advance by hand: `found` → `drafted` → `sent` → `replied`.

Results land in three places:

1. **Dashboard** — the **AI BDA** tab (`/leads`) lists every lead with filters,
   the drafted email (expandable), a link to the source, and the status.
2. **CSV** — `data/bda_leads.csv` for export / mail-merge.
3. **SQLite** — `data/bda_leads.db`, table `leads` (deduped by lead key).

---

## Where the leads come from

| Source | Needs a key? | What it finds |
| --- | --- | --- |
| **OpenStreetMap** (Overpass + Nominatim) | No — free | Local cafes, restaurants, bakeries, shops, salons, gyms **without a real website** |
| **Google Places** | Optional — add a key in `config/bda.yaml` | Same, from Google's business data, when you want wider / fresher coverage |
| **Freelance gig feeds** (WeWorkRemotely, Remotive) | No — free | Online web-development projects (website / landing-page / React / Next.js / WordPress / Shopify work) |

A business is kept as a lead **only** when it has no website, or only a
social-media link (Facebook / Instagram / Zomato / Swiggy / WhatsApp) and no real
site of its own — exactly the businesses that would benefit from one.

Google Places is off until you add a key:

```yaml
# config/bda.yaml
google_places:
  api_key: ""        # paste your key here to turn Places on
```

Leaving it empty is fine — OpenStreetMap already returns real leads for free.

---

## Who the email comes from

Every draft is signed as **Harshank's personal identity**, never Ethara AI:

- **Harshank Kanungo** · harshankkanungo259@gmail.com · +91 8109774968
- Portfolio: https://github.com/harshankgit

The business email is honest and specific: it names the real business, notes that
they don't appear to have a website, and offers to build one to grow their
business. The gig email pitches Harshank's fit for the listed project.

---

## How to run it

```bash
# find leads, draft emails, write CSV — draft only, nothing is sent
python -m jobbot.cli bda
```

Useful flags:

| Flag | Effect |
| --- | --- |
| `--india-only` | Search only the India cities |
| `--uk-only` | Search only the UK cities |
| `--businesses-only` | Skip the freelance gig feeds |
| `--gigs-only` | Skip the local-business search |
| `--limit N` | Cap the total number of leads this run |

After a run, open the **AI BDA** tab on the dashboard to review the drafts.

---

## Configuration (`config/bda.yaml`)

- `sender` — Harshank's name, email, phone, portfolio, LinkedIn, tagline.
- `cities` — India and UK cities to search (geocoded by name, free).
- `categories` — business types worth a website (cafe, restaurant, bakery,
  bar, fast_food, clothes, shoes, jewelry, beauty, hairdresser, gym, florist,
  furniture, electronics).
- `search_radius_m`, `max_per_city` — how wide and how many per city.
- `gig_feeds`, `gig_keywords` — freelance feeds and the words that mark a
  listing as web-development work.
- `google_places.api_key` — optional Places key (empty = off).
- `email` / `gig_email` — the outreach templates (business vs. gig), with
  placeholders for the business, city, title and sender details.

---

## Data model (`leads` table / CSV columns)

`kind` · `name` · `business_type` · `city` · `country` · `address` · `email` ·
`phone` · `website` · `has_website` · `source` · `source_url` · `why` ·
`email_subject` · `email_body` · `status` · `found_at`

`kind` is `business` (a local shop that needs a site) or `gig` (a freelance
listing). Leads are deduped by a stable key (email / source URL / name+city), so
re-running the agent updates existing leads instead of duplicating them, while
preserving any status you've advanced to `sent` or `replied`.
