# 📋 Registration-to-Feed Onboarding & Anti-Hallucination Architecture

> **Feature Specification**: Automatic Resume Ingestion, Profile Completion & Live Feed Filter Defaulting  
> **Standard**: Zero Fake Data · Strict Verification · Transparent Defaulting

---

## 1. Feature Flow Overview

When a candidate registers, ApplyPilot immediately transitions to an onboarding step that prompts for their resume, extracts verified profile data, and automatically sets the user's defaults in the Job Discovery Feed.

```
Candidate Registers
       │
       ▼
[Onboarding Modal Step: Upload Resume (.pdf, .docx, .tex, .txt)]
       │
       ▼
[/api/resume/parse Universal Extractor]
       │
       ├─► 1. Candidate Identity (Name, Email, Phone, Location)
       ├─► 2. Target Role (Extracted Title / Experience Headline)
       ├─► 3. Technical Skills (Normalized Taxonomy Match)
       ├─► 4. Graduation Batch (2026, 2027, 2028, 2029)
       └─► 5. Employment Type (Internship if active student, else Full Time)
       │
       ▼
[Interactive Profile Confirmation Card]
       │ (User reviews, edits role/location if needed, or clicks Save)
       ▼
[Saved to Database (`/api/auth/update-profile`) + appStore State]
       │
       ▼
[Redirects directly to Job Discovery Feed (`DiscoveryStep`)]
       │
       ├─► Search Role input  = Candidate Target Role (Default)
       ├─► Location input     = Candidate Location (Default)
       ├─► Batch Filter       = Candidate Graduating Batch (Default)
       ├─► Job Type Filter    = Candidate Employment Type (Default)
       └─► Workplace Filter   = Candidate Workplace Mode (Default)
       │
       ▼
[Candidate Clicks Search or Edits Filters Freely]
```

---

## 2. Hard Anti-Hallucination Rules (Zero-Fabrication Contract)

Under ApplyPilot's strict anti-hallucination contracts, **the parser and profile engine are strictly forbidden from inventing data**:

| Field | Ground-Truth Contract | Anti-Hallucination Guardrail |
| :--- | :--- | :--- |
| **Candidate Name** | Verbatim header text from document. | If missing, falls back to registration name; never invents names. |
| **Skills** | Exact string or alias match against `SKILL_DICT`. | Prohibited from inventing unlisted skills (e.g. AWS, Kubernetes if not written). |
| **Graduation Year / Batch** | Exact 4-digit year extracted from `education.endDate` or degree range. | Never guesses or defaults to arbitrary years. If absent, sets `'All Batches'`. |
| **Compensation / Salary** | Verbatim parsed currency strings (`₹`, `$`, `€`). | Never assumes industry medians ($80k–$120k). If not in posting, remains `null`. |
| **Companies & Degrees** | Verbatim institution and organization names. | Never hallucinates Ivy League or FAANG associations. |
| **Remote vs. Onsite** | Explicit platform flags (`f_WT=2`) or headline string. | General boilerplate (*"flexible hybrid culture"*) is barred from marking Onsite as Remote. |

---

## 3. How the Defaults Propagate to Job Feed (`DiscoveryStep`)

1. **State Persistence**:
   - `updateProfile` stores the verified data in the SQLite `users` table (`profile_json`) and `candidate_profiles` table.
   - `appStore` updates `searchRole`, `searchLocation`, and active user preferences.

2. **Automatic Initialization**:
   - In `DiscoveryStep.jsx`:
     - `searchTerm`: initialized with `user.preferences.targetRole || user.roleTitle`.
     - `searchLocation`: initialized with `user.preferences.location`.
     - `batchFilter`: initialized with `user.preferences.graduationBatch`.
     - `jobTypeFilter`: initialized with `user.preferences.jobType`.
     - `workplaceFilter`: initialized with `user.preferences.workplaceType`.

3. **User Freedom**:
   - The defaults are pre-populated so the candidate can simply press **Search** or press **Enter** to instantly see tailored opportunities.
   - Every filter dropdown and input remains 100% interactive — candidates can freely override any filter and search again anytime.

---

## 4. Supported Resume Formats

- **PDF (`.pdf`)**: Native binary parsing with layout and text extraction.
- **DOCX (`.docx`)**: Mammoth XML document extraction.
- **LaTeX (`.tex`)**: Built-in TeX sanitizer that strips macros (`\documentclass`, `\section`, `\textbf`) while preserving hyperlinks and bullet hierarchy.
- **Plain Text / Markdown (`.txt`, `.md`)**: Raw string parsing.

---

*Document: REGISTRATION_RESUME_ONBOARDING_WORKFLOW.md*  
*ApplyPilot Commercial SaaS Platform*
