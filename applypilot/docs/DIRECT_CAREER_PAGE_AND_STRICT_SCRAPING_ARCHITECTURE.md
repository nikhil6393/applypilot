# Direct Company Career Page & Strict Filter-First Scraping Architecture

This document explains ApplyPilot's platform-independent **Company Career Page Discovery System**, its **6-Rule Anti-Hallucination Gate**, its **Strict Search-First & Filter-First Pipeline**, and the verified hardcoded ATS board list.

---

## 1. Architecture Flow

```mermaid
flowchart TD
    A["User Sets Filters (Role, Location, Job Type, Workplace, Batch, Platform)"] --> B["User Clicks Search — Strict Trigger Gate"]
    B --> C["GET /api/jobs/stream-search?source=company_careers"]
    C --> D["SSRF Guard — assertSafeUrl()"]
    D --> E["companyCareers() — Multi-Board Orchestrator"]
    E --> F["fetchEmbeddedAtsJobs() per board (parallel)"]
    F --> |"Greenhouse"| G["boards-api.greenhouse.io/v1/boards/{slug}/jobs"]
    F --> |"Lever"| H["api.lever.co/v0/postings/{slug}?mode=json"]
    F --> |"Ashby"| I["api.ashbyhq.com/posting-api/job-board/{slug}"]
    G & H & I --> J["Role-title filter only — location filter handled downstream"]
    J --> K["validateAndFilterJobs() — VALID_SOURCES includes company_career"]
    K --> L["filterJobsByCriteria() — location-aware with remote-job inclusion fix"]
    L --> M["Live SSE stream to Discovery Feed"]
```

> [!IMPORTANT]
> **Remote Job Inclusion Fix** (`geo-resolver.js`): Jobs with location `"Remote"` (and no explicit foreign-country indicator) now pass through any country-based location filter. This means GitLab, Cloudflare, Coinbase "Remote" postings correctly appear for India / USA / Europe searches.

---

## 2. Verified Hardcoded ATS Boards (`directAtsBoards`)

Defined in [`career-pages.js`](file:///e:/all%20projects/scrapjob/applypilot/server/scrape/career-pages.js). **Only verified-working API slugs are included.**

| Company | ATS Type | Slug | Live Jobs |
|---------|----------|------|-----------|
| Razorpay | Greenhouse | `razorpaysoftwareprivatelimited` | ~53 |
| Meesho | Lever | `meesho` | ~220 |
| CRED | Lever | `cred` | ~14 |
| Cloudflare | Greenhouse | `cloudflare` | ~533 |
| GitLab | Greenhouse | `gitlab` | ~243 |
| Stripe | Greenhouse | `stripe` | ~765 |
| Coinbase | Greenhouse | `coinbase` | ~256 |
| Linear | Ashby | `linear` | ~30 |

> [!TIP]
> **To add a new company**: Find the ATS slug by visiting `boards.greenhouse.io/<slug>`, `jobs.lever.co/<slug>`, or `jobs.ashbyhq.com/<slug>` in your browser. If a jobs list loads, the slug is valid — add it to `directAtsBoards` in `career-pages.js`.

---

## 3. Tiered Extraction via `scrapeCompanyCareerPage()` (Custom Company URL)

Used when the user enters a custom company URL in the "Company site" field. Implemented in [`career-pages.js`](file:///e:/all%20projects/scrapjob/applypilot/server/scrape/career-pages.js):

1. **Tier 1 — Schema.org `JSON-LD` (`@type: "JobPosting"`)**
   - Parses `<script type="application/ld+json">` including `@graph` arrays.
   - Extracts `title`, `hiringOrganization`, `jobLocation`, `datePosted`, `validThrough`, `employmentType`, `baseSalary` (only when explicitly present), and cleaned Markdown `description`.

2. **Tier 2 — Embedded ATS Portals**
   - **Workday** (`*.myworkdayjobs.com`): Resolves tenant/site and calls `POST /wday/cxs/<tenant>/<site>/jobs`.
   - **Startup & Corporate**: Detects embedded **Greenhouse**, **Lever**, **Ashby**, **SmartRecruiters**, **Workable**, **BambooHR**, **Recruitee**, **Darwinbox**, **Zoho Recruit**, **Keka**.

3. **Tier 3 — Next.js `__NEXT_DATA__` Hydration**
   - Walks the page's JSON for `title` + `url`/`absolute_url` pairs.

4. **Tier 4 — Semantic HTML Crawler + Sitemap Fallback**
   - Extracts job links via Cheerio, filters navigation/marketing links, fetches detail pages.
   - Falls back to `sitemap.xml` / `sitemap-jobs.xml` if no links found.

---

## 4. Strict Search-First & Filter Enforcement

- **Zero Early Results**: [`App.jsx`](file:///e:/all%20projects/scrapjob/applypilot/src/App.jsx) doesn't pre-load any cached jobs on startup.
- **No Auto-Scrape**: [`DiscoveryStep.jsx`](file:///e:/all%20projects/scrapjob/applypilot/src/components/DiscoveryStep.jsx) only triggers scraping when user clicks **Search**.
- **All Filters Enforced**: `Role`, `Location`, `Job Type`, `Workplace`, `Batch`, `Posted Within` all applied before any result is shown.
- **Remote jobs always pass location filter**: A job marked `Remote` with no explicit foreign-country is included for any searched location.

---

## 5. Anti-Hallucination & Security Rules (6 Rules)

1. **Zero Synthetic Data** — missing salary, location, or dates stay `null`/empty; never fabricated.
2. **Cryptographic Provenance** — every job carries `source: 'company_career'`, `careerPageUrl`, `applyUrl`, `extractionMethod` (`json-ld` | `greenhouse-embed` | `lever-embed` | `ashby-embed` | `workday-api` | `next-data` | `dom-crawl`), and `extractedAt`.
3. **Same-Domain / Verified ATS Anchoring** — discovered links must belong to the company root domain or a `VERIFIED_ATS_HOSTS` entry.
4. **Navigation & Thin-Content Rejection** — links matching nav terms (*About Us, Benefits, Login, View All*) or pages with `< 120` body chars are dropped.
5. **Live Expiration Check** — postings with `validThrough < now` or closed markers are rejected.
6. **SSRF Protection** — every URL passes `assertSafeUrl()` before any network request.

---

## 6. API Reference

**`GET /api/jobs/stream-search`**
- Supports `source=company_careers` and optional `companyUrl=<domain-or-url>`.
- Standard filter params: `roles`, `location`, `timeWindow`, `jobType`, `workplaceType`, `batchYear`.

**`POST /api/jobs/career-scan`**
- Body: `{ companyUrl, query?, location?, jobType?, workplaceType? }`
- Validates with Zod + SSRF guard. Returns `{ success, count, jobs }`.

---

## 7. Key Files

| File | Role |
|------|------|
| [`server/scrape/career-pages.js`](file:///e:/all%20projects/scrapjob/applypilot/server/scrape/career-pages.js) | Main scraper — 4 tiers + ATS board orchestration |
| [`server/scrape/geo-resolver.js`](file:///e:/all%20projects/scrapjob/applypilot/server/scrape/geo-resolver.js) | Location matching — remote jobs pass through for any country search |
| [`server/scrape/validator.js`](file:///e:/all%20projects/scrapjob/applypilot/server/scrape/validator.js) | `VALID_SOURCES` includes `company_career`; `filterJobsByCriteria` |
| [`server/routes/jobs.js`](file:///e:/all%20projects/scrapjob/applypilot/server/routes/jobs.js) | `runScraper` orchestration; `company_careers` scraper definition |
| [`server/tests/career-page-scraper.test.js`](file:///e:/all%20projects/scrapjob/applypilot/server/tests/career-page-scraper.test.js) | 5 unit tests: JSON-LD, expiry, ATS detection, Next.js, SSRF |
