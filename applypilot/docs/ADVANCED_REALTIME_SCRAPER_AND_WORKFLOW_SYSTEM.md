# 🚀 ApplyPilot — Advanced Real-Time Scraper Engine & Multi-Region Workflow System

> **Production Architectural Specification & Operator Guide**  
> *Zero Fake Data · Strict Anti-Hallucination Contracts · Real-Time Multi-Region Ingestion*

---

## 📑 Table of Contents
1. [Executive Summary & Core Philosophy](#1-executive-summary--core-philosophy)
2. [Active Student & New Grad Batch Matrix (2026–2029)](#2-active-student--new-grad-batch-matrix-20262029)
3. [Multi-Region Ingestion (Sweden, Europe, India & Global)](#3-multi-region-ingestion-sweden-europe-india--global)
4. [Scraper Engine Architecture](#4-scraper-engine-architecture)
   - [LinkedIn Real-Time Guest Engine](#41-linkedin-real-time-guest-engine)
   - [Glassdoor Real-Time Engine](#42-glassdoor-real-time-engine)
   - [Enterprise ATS Direct API Connectors](#43-enterprise-ats-direct-api-connectors)
   - [Dedicated Regional Scrapers](#44-dedicated-regional-scrapers)
5. [Hard Anti-Hallucination & Anti-Fake Guardrails](#5-hard-anti-hallucination--anti-fake-guardrails)
6. [End-to-End System Workflow](#6-end-to-end-system-workflow)
7. [Verification, Health & Monitoring Matrix](#7-verification-health--monitoring-matrix)

---

## 1. Executive Summary & Core Philosophy

ApplyPilot operates on a **zero-hallucination, ground-truth-first** principle. In recruitment and automated job discovery, inaccurate information (such as invented salaries, false "Remote" classifications, or outdated graduation batches) damages candidate applications and wastes critical time.

### Core Architecture Highlights:
- **Zero Login & Zero Synthetic Data**: All scrapers query authentic, public, and real-time feeds without requiring user login credentials or storing brittle browser session cookies.
- **Sub-Minute Precision**: Live timestamp parsing (`"just now"`, `"15m ago"`, `"1h ago"`) prevents showing stale, expired, or closed listings.
- **Strict Verification Gate**: 100% of scraped postings pass through `validator.js` and `metadata-extractor.js` before ever touching database storage or reaching candidate feeds.

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                               APPLYPILOT INGESTION PIPELINE                            │
└────────────────────────────────────────────────────────────────────────────────────────┘
  [LinkedIn Real-Time] ──┐
  [Glassdoor Real-Time] ─┤
  [SmartRecruiters] ─────┤
  [Arbeitnow (EU/SE)] ───┼──► [Anti-Hallucination Validator] ──► [Geo Resolver] ──► [Stream SSE / UI]
  [Naukri / Internshala] ─┤     - Zero Dummy Slugs                 - Sweden           - Live Job Feed
  [Greenhouse / Lever] ──┘     - Real Salary or Null              - Europe / UK      - Real-Time Counters
                               - Visa Disqualification            - India Tech Hubs  - Deterministic Fit
```

---

## 2. Active Student & New Grad Batch Matrix (2026–2029)

### Why 2024 & 2025 Have Been Retired
The calendar has moved forward. **2024 and 2025 cohorts have already graduated**. Classifying college internships under 2024 or 2025 causes mismatch errors with recruiters.

### Current Supported Cohorts:
| Graduation Cohort | Current Academic Standing | Eligible Opportunities |
| :--- | :--- | :--- |
| **Batch 2026** | Final Year / Graduating Seniors | Immediate Freshers, New Grad SDE 1, Spring/Fall Co-ops |
| **Batch 2027** | Pre-Final Year (Penultimate / 3rd Year) | Summer 2027 Internships, 6-Month Industrial Training |
| **Batch 2028** | Sophomore (2nd Year / Core Batch) | Sophomore Internships, Research Fellowships, Campus Trainee |
| **Batch 2029** | Freshman (1st Year) | Early Talent Programs, Hackathon Fast-Tracks, Apprentice Roles |
| **All Batches** | Open Eligibility | Skill-gated roles without strict degree graduation constraints |

- **Automated Year Filtering**: The regex parser detects explicit phrasing (`"class of 2027"`, `"graduating in 2028"`, `"penultimate year"`, `"pre-final year"`) and excludes past years (`<= 2025`) from student internship tags.

---

## 3. Multi-Region Ingestion (Sweden, Europe, India & Global)

ApplyPilot’s hierarchical geographic resolver (`geo-resolver.js`) accurately routes and normalizes locations:

### 🇸🇪 Sweden & Nordic Cluster
- **Country Aliases**: `sweden`, `se`, `sverige`, `nordic`
- **Metropolitan Hubs**:
  - **Stockholm**: Sweden's primary tech capital (Klarna, Spotify, King, Ericsson, Einride).
  - **Gothenburg**: Autonomous tech, automotive, and backend software (Volvo, Polestar).
  - **Malmö**: Cross-border Nordic hub connected to Copenhagen.
- **European Work Terms**: Native extraction of European working student roles: **`werkstudent`**, **`praktikant`**, **`working student`**, and **`trainee`**.

### 🇪🇺 European Union & UK
- **Countries**: United Kingdom, Germany, Netherlands, France, Ireland, Switzerland, Austria, Poland, Spain.
- **Major Tech Cities**: London, Berlin, Munich, Amsterdam, Dublin, Paris, Zurich, Vienna, Warsaw, Barcelona, Madrid.
- **Dedicated EU Sources**: **Arbeitnow** (European tech boards) and **SmartRecruiters** enterprise boards.

### 🇮🇳 India Tech Hubs
- **Tier-1 Hubs & Micro-Clusters**:
  - **Bengaluru**: Koramangala, Indiranagar, HSR Layout, Bellandur, Whitefield, Outer Ring Road.
  - **Hyderabad**: Hitec City, Gachibowli, Madhapur, Kondapur.
  - **Pune**: Hinjawadi, Kharadi, Magarpatta, Baner, Wakad.
  - **Delhi NCR**: Gurugram (Cyber City, Golf Course Rd), Noida (Sec 62, Sec 125, Sec 135).
  - **Other Key Cities**: Mumbai, Chennai, Kolkata, Ahmedabad (GIFT City), Kochi (Infopark), Coimbatore.
- **Dedicated Indian Sources**: **Naukri**, **Internshala**, **Unstop**, and LinkedIn India Guest query pool.

### 🌐 Global Remote & Anywhere
- **Strict Verification**: Roles classified as `Remote` must explicitly declare `remote: true`, `workplace: "remote"`, or have `"Remote" / "Anywhere"` in their headline location.

---

## 4. Scraper Engine Architecture

### 4.1. LinkedIn Real-Time Guest Engine (`linkedin-realtime.js`)
- **Zero-Login Operation**: Uses LinkedIn’s guest search endpoint (`linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search`).
- **Sub-Minute Freshness**: Implements strict `f_TPR` time-posted filters:
  - `1h`: `&f_TPR=r3600` (sub-hour postings)
  - `24h`: `&f_TPR=r86400` (past 24 hours)
  - `7d`: `&f_TPR=r604800` (past week)
- **Multi-Region Fan-Out**: Automatically expands single queries into parallel requests across regional hubs (e.g. searching Sweden fans out to Stockholm and Gothenburg; searching India fans out to Bengaluru, Hyderabad, and Pune).
- **Circuit Breaker**: Protects system stability with automated rate-limit detection and cool-down states.

### 4.2. Glassdoor Real-Time Engine (`glassdoor.js`)
- **High-Fidelity Parsing**: Ingests Glassdoor’s public job search directory and JSON-LD structured schemas (`@type: "JobPosting"`).
- **Direct Career Links**: Extracts clean job URLs and canonical employer links without referral/affiliate baggage.
- **Zero-Hallucination Salary**: Only extracts authentic compensation figures explicitly printed on the job card (e.g., `"€50K - €65K (Employer est.)"` or `"$120,000 - $150,000"`). Missing salary is strictly kept `null`.
- **Date Sort**: Employs `sortBy=date_desc` to capture the newest verified postings.

### 4.3. Enterprise ATS Direct API Connectors
- **Greenhouse (`greenhouse.js`)**: Direct zero-auth querying across top tech boards (Stripe, Figma, Databricks, Scale AI, Ramp, Cloudflare, DoorDash).
- **Lever (`lever.js`)**: Direct API integration for Palantir, Netlify, Datadog, Atlassian, Coursera, Spotify.
- **Ashby (`ashby.js`)**: Real-time querying across modern AI startups and high-growth scaleups.
- **SmartRecruiters (`smartrecruiters.js`)**: Real-time public API queries for global enterprises (Bosch Group, Visa, Publicis Sapient, KONE, Alstom, Equinix).

### 4.4. Dedicated Regional Scrapers
- **Arbeitnow (`arbeitnow.js`)**: European job board specializing in EU and Nordic tech roles.
- **Naukri (`naukri.js`)**: Dedicated Indian tech aggregator.
- **Internshala & Unstop (`internshala.js`, `unstop.js`)**: Direct college student & internship feeds.

---

## 5. Hard Anti-Hallucination & Anti-Fake Guardrails

Every listing must pass through the rules declared in `applypilot/docs/ANTI_HALLUCINATION_RULES.md`:

| Rule | Contract | Rejection Action |
| :--- | :--- | :--- |
| **Rule 1.1** | Zero-Fabrication Compensation | If salary is missing from source text, `salary` **must be null**. Never guess averages. |
| **Rule 1.2** | Strict Workplace Anchoring | Description boilerplate (e.g. *"remote-friendly culture"*) cannot override an on-site office. |
| **Rule 1.3** | Foreign Non-Sponsorship Clause Scan | Foreign jobs stating `"no H-1B sponsorship"` or `"local authorization only"` are tagged: `❌ No Visa Sponsorship`. |
| **Rule 1.4** | Authentic Direct URLs Only | Synthetic or dummy slugs (e.g. `job-listings-software-engineer-intern-...`) are permanently dropped. |
| **Rule 1.5** | Verbatim Titles & Authentic Companies | Generic placeholders like `"see listing"`, `"sample company"`, or `"tech company"` are rejected. |

---

## 6. End-to-End System Workflow

```
┌────────────────────────────────────────────────────────────────────────┐
│                   CANDIDATE INTERACTION WORKFLOW                       │
└────────────────────────────────────────────────────────────────────────┘

  [1. Resume Parsing & Verification]
        │ Universal Parser (PDF, DOCX, LaTeX .tex)
        ▼
  [2. Discovery Feed & Smart Filtering]
        │ Filter by Batch (2026–2029), Region (Sweden, Europe, India), Source
        ▼
  [3. Deterministic Fit Scoring]
        │ 0–100 Hard Skill Overlap + Recency + Experience Match
        ▼
  [4. Exact Resume Studio & Tailoring]
        │ 3-Column Studio: Score Navigator | Document Viewer | AI Inspector
        │ Truth-Anchored Action Verb Rewrites (No hallucinated facts)
        ▼
  [5. Direct Apply & Status Tracking]
        │ 1-Click Redirect to Authentic Employer Application Portal
        ▼
  [6. Telemetry & Tracker Dashboard]
        │ Real-Time Application Lifecycle Tracking (Applied, Interview, Offer)
```

1. **Step 1: Universal Document Ingestion**  
   Candidates upload their resume (`.pdf`, `.docx`, or native `.tex` LaTeX). The parser extracts structured contact info, experiences, projects, and skills.

2. **Step 2: Real-Time Job Discovery**  
   Candidates filter by:
   - **Target Batch**: 2026 (New Grad), 2027 (Pre-Final), 2028 (Core Intern), 2029 (Freshman).
   - **Geography**: Sweden, Europe / UK, India Tech Hubs, or Worldwide Remote.
   - **Platform**: LinkedIn, Glassdoor, Greenhouse, Lever, Ashby, SmartRecruiters, etc.
   - **Time Posted**: `<1h` (Just Posted), `Past 24h`, `Past 3 Days`, `Past Week`.

3. **Step 3: Deterministic Fit Scoring**  
   Calculates mathematically grounded fit scores (0–100) comparing resume skill taxonomy against job descriptions without LLM hallucinations.

4. **Step 4: Truth-Anchored Resume Studio**  
   Offers line-by-line ATS quality grading (Brevity, Impact, Style, Structure) and 1-click truth-anchored bullet improvements using verified strong action verbs.

5. **Step 5: Direct Application & Tracker**  
   Provides verified employer URLs for direct application and logs submission records in the local SQLite database.

---

## 7. Verification, Health & Monitoring Matrix

- **Background Health Check**: The server orchestrator polls configured sources every 180 seconds.
- **SSE Stream**: Real-time push updates broadcast new discoveries to `/api/monitor/stream`.
- **Automated Circuit Breaker**: If any source hits 3 consecutive network failures, it enters a 60-second cooldown period to prevent IP blocking.
- **Unit Test Suite**: Run `npx vitest run` inside `applypilot` to verify all anti-hallucination contracts and scraper adapters.

---

*Document Version: 2.0 (Updated November 2026)*  
*Platform: ApplyPilot Commercial Engine*
