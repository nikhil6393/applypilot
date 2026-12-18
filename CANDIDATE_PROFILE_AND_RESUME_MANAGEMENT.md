# Candidate Profile & Resume Management System

## 1. Executive Summary & Design Philosophy
In adherence to the `/ponytail` philosophy (simplest solution, zero bloat, anti-hallucination, code-first), the candidate settings experience has been refactored and consolidated into a unified, dedicated **Candidate Profile & Resume Management** screen.

### What Was Removed:
The redundant sub-tabs shown in previous settings screens were eliminated:
1. ❌ **Automation Guardrails**: Removed noisy sliders and policy toggles that distracted from candidate truth.
2. ❌ **Job Boards & Scrapers**: Removed toggles that created artificial board fragmentation. Scrapers now run cleanly through the unified orchestrator and regional fan-outs.
3. ❌ **Security & Account**: Removed intermediate account clutter to keep the focus exclusively on candidate credentials, work authorization, graduation cohort, and active resumes.

---

## 2. Enhanced Candidate Profile Specifications

The profile now serves as the **Candidate Truth Anchor** across the entire application:

### A. Active Resume & Document Management (Post-Registration Upload & Update)
* **Real-time Re-upload & Parse**: Candidates can drop or upload an updated resume document (`.pdf`, `.docx`, `.txt`, `.tex`) at any time after registration.
* **Zero-Hallucination Extraction**: Invokes `/api/resume/parse` on the server using deterministic parsing to extract:
  * Candidate full legal name, phone, and contact location.
  * Target job roles & professional summary.
  * University/College & Degree.
  * Graduating Cohort (`2026`, `2027`, `2028`, `2029`).
  * Core technical skill set.
* **Instant Feed & Profile Synchronization**:
  * Auto-updates the candidate's profile state in SQLite (`profile_json` and `candidate_profiles`).
  * Updates `localStorage` and `useAppStore` in real-time.
  * Keeps the Discovery Job Feed filters defaulted to the newly extracted target role, location, batch, and job type.

### B. Candidate Identity & Professional Summary
* **Candidate Avatar**: Compressed WebP avatar upload with one-click preview and removal.
* **Full Legal Name**: Verified candidate name.
* **Account Email**: Read-only authenticated login email.
* **Professional Headline / Bio**: Truth-anchored overview of background, technical domain, and achievements.

### C. Career Goals, Job Types & Workplace Modes
* **Primary Target Role**: (e.g., Software Development Engineer, Frontend Engineer, AI Engineer) — directly powers default scraper keywords.
* **Secondary / Alternative Roles**: Related job roles (e.g., Full Stack Engineer, Cloud Intern).
* **Target Job Type**:
  * `Internship / Co-op`
  * `Full Time`
  * `Contract / Freelance`
  * `All Types`
* **Workplace Mode**:
  * `Remote Only`
  * `Hybrid`
  * `On-site`
  * `All Workplace Modes`
* **Expected Compensation / Stipend**: Target stipend or compensation expectations (e.g., ₹35,000/mo, SEK 38,000/mo, $85,000/yr).

### D. Academics & Graduating Cohort (Modernized Batches)
* **University / College Name**: Academic institution.
* **Degree & Major**: e.g. B.Tech Computer Science, MS Software Engineering.
* **Graduating Batch Cohort**:
  * `2026`: Final Year Graduating Class
  * `2027`: Pre-Final Year (Summer Internships)
  * `2028`: Sophomore (Spring/Fall Internships)
  * `2029`: Freshman
  * `Alumni`: Experienced Professionals
  * `All Cohorts`

### E. Work Authorization & Mobility
* **Work Authorization Status**:
  * `Citizen` (No visa required)
  * `Permanent Resident` (PR / Green Card)
  * `Requires Visa Sponsorship` (Work Permit / EU Blue Card / H-1B)
  * `Student Visa Eligible` (CPT / OPT / Internship Authorized)
  * `Open to Relocation Worldwide`
* **Target Region / Country**:
  * `India` (Bengaluru, Hyderabad, Pune, Delhi NCR)
  * `Sweden` (Stockholm, Gothenburg, Malmö)
  * `Europe` (Germany, UK, Netherlands, Ireland)
  * `USA & Canada`
  * `Remote Worldwide`

### F. Professional Links & Portfolio
* **LinkedIn Profile**: Verified profile link.
* **GitHub Profile**: Codebase and repository link.
* **Portfolio Website**: Personal projects and interactive demo link.

### G. Core Technical Skills Tag Studio
* Interactive chips with instant deletion (`X`).
* Input bar for adding new skills with `Enter` or click.
* Directly indexes skills for ATS scoring and job description similarity checks.

---

## 3. Data Flow Architecture

```
User uploads / updates resume (PDF / DOCX)
                  │
                  ▼
         POST /api/resume/parse
                  │
                  ▼
      Server Deterministic AI Parser
                  │
                  ▼
   Auto-Populate Profile State + Preferences
                  │
         ┌────────┴────────┐
         ▼                 ▼
   updateProfile()    onUpdateResume()
         │                 │
         ▼                 ▼
SQLite Database Sync  Discovery Feed Defaults Updated
(users & candidate_profiles) (Role, Location, Batch, Type)
```

---

## 4. Verification & Testing

* **Vite Bundle Build**: `✓ built in 5.83s` with 0 errors.
* **Precision Scraper Test Suite**: `9/9 passed` in 858ms.
* **Hot Module Reload**: Verified live at `http://localhost:3000`.
