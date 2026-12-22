# MAVIRA — AI Vendor Intelligence & Risk Assessment

<div align="center">

![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20Postgres-3ECF8E?logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-Services-000000?logo=vercel&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

**A multi-tenant, evidence-grounded AI vendor risk platform.**
Upload a vendor inventory, get AI-usage verdicts, risk scores and prioritised actions for every vendor.
Every finding quotes the exact sentence it came from. Deterministic by default, no LLM needed.

[Quick start](#quick-start-local) · [Deploy](#deploy-to-vercel--supabase) · [Architecture](#architecture) · [Methodology](#methodology) · [API](#api-reference)

</div>

---

## What is MAVIRA?

MAVIRA ingests a financial institution's vendor inventory workbook, automatically determines how deeply each vendor should be investigated based on criticality, collects OSINT evidence from public web pages, and runs a fully deterministic pipeline to answer:

> *"Does this vendor use AI in the service it provides to us — and if so, what is the security risk?"*

Every finding is grounded in an exact verbatim excerpt from a public source. No hallucination, no invented quotes. Analysts can approve, override, or trigger a reassessment, then export the completed workbook for submission.

### Key capabilities

| Capability | Implementation |
|---|---|
| 5-factor criticality scoring with escalation floors | `backend/app/services/criticality/` |
| Criticality-driven OSINT depth tiers | `backend/app/services/depth/` |
| Provider-agnostic OSINT (Serper, Tavily, Brave, cached snapshot) | `backend/app/services/osint/` |
| SSRF-safe, robots-aware fetcher with ETag caching | `backend/app/services/extraction/fetcher.py` |
| Evidence strength scoring (0–100) with 7 evidence natures | `backend/app/services/evidence/` |
| Exact-excerpt validation — fabricated quotes are rejected | `backend/app/services/evidence/validator.py` |
| Deterministic risk engine, 9 categories, unknowns labelled | `backend/app/services/risk/engine.py` |
| Rule-grounded recommendation engine (P1–P4, due-date SLA) | `backend/app/services/recommendations/engine.py` |
| Append-only analyst review + immutable audit trail | `backend/app/services/review/` |
| Workspaces, roles and invite links (multi-tenant SaaS) | `backend/app/api/routes/workspaces.py` |
| Supabase Auth token verification (JWKS or HS256) | `backend/app/core/auth.py` |
| Serverless-safe runs: atomic vendor claims, retry, scheduled sweep | `backend/app/services/pipeline/orchestrator.py` |
| Excel write-back preserving original workbook styles | `backend/app/services/export/excel_writer.py` |
| All weights, thresholds, and rules in one YAML | `backend/app/config/methodology.yaml` |

---

## Architecture

One Vercel project, two services that ship together ([Vercel Services](https://vercel.com/docs/services), in beta), plus Supabase for sign-in and the database.

```mermaid
flowchart LR
    B[Browser] -->|pages, /api/*| W
    B -->|sign-in| SA[Supabase Auth]
    subgraph Vercel["Vercel project"]
        W["web · Next.js 16<br/>pages + same-origin /api proxy<br/>adds the user's access token"]
        A["api · FastAPI (Python)<br/>verifies token, scopes to workspace<br/>8-stage deterministic pipeline"]
        S(["Schedule every 15 min<br/>/cron/sweep"])
        W -->|private binding BACKEND_URL| A
        S --> W
    end
    A -->|SQLAlchemy, pooler :6543| DB[(Supabase Postgres<br/>RLS on, no public access)]
    A -.->|JWKS| SA
    A -.->|LIVE mode only| OS[Search provider + public pages]
```

- **Sign-in:** Supabase Auth (email + password, magic link, password reset). The web app keeps the session in cookies; its `/api` proxy forwards the access token, and the API verifies it on every request (asymmetric signing keys via JWKS, or the legacy HS256 secret).
- **Tenancy:** every import, run, methodology version and audit event belongs to a **workspace**. Members have a role: **Viewer** (read), **Analyst** (upload, run, request reassessment), **Reviewer** (approve, override), **Admin** (methodology, team, data). Roles come from membership, never from request headers.
- **Database:** Supabase Postgres, schema managed by Alembic (also exported as plain SQL in `supabase/migrations`). Row level security is switched on for every table with no policies, so the public Data API exposes nothing; only the API (connecting as the table owner) reads and writes.
- **Runs on serverless:** nothing runs in the background on Vercel. A run stays queued and moves forward one vendor per `POST /api/runs/{id}/advance` call, which the run page makes while it is open. Each vendor is claimed atomically, so several tabs never assess the same vendor twice. A schedule calls `/cron/sweep` every 15 minutes to finish runs nobody is watching and to retry vendors whose function timed out. Locally, `WORKER_MODE=inline` runs the whole run in a background thread.
- **Files:** uploaded workbooks are stored in the database (no disk needed), so the export can write findings back into the original workbook with its styles intact.

---

## 8-Stage Assessment Pipeline

```mermaid
flowchart LR
    A([Excel Upload]) --> B[1 · Profile\nparse & validate\nvendor fields]
    B --> C[2 · Criticality\n5 factors × weights\n+ escalation floors]
    C --> D[3 · Depth Tier\nLOW → MED → HIGH\n→ CRITICAL]
    D --> E[4 · Search Strategy\nbuild query plan\nfor depth tier]
    E --> F[5 · OSINT Collection\nserp → fetch\nor demo cache]
    F --> G[6 · Evidence Extraction\nexcerpt · validate\nnature · strength]
    G --> H[7 · AI Usage Decision\nYES / INCONCLUSIVE\n/ NO + confidence]
    H --> I[8 · Risk & Recommendations\n9 risk categories\nP1–P4 actions]
    I --> J([Analyst Review\napprove / override\n/ reassess])
    J --> K([Excel Export\nfindings + evidence log\n+ methodology sheet])

    style A fill:#0D1B3E,color:#fff
    style K fill:#E05A0E,color:#fff
```

---

## Criticality Scoring

```mermaid
flowchart TD
    START([Vendor Input]) --> W{Weighted Score\n= OD×0.30 + DS×0.25\n+ PF×0.15 + RE×0.15\n+ VL×0.15}

    W --> T1{score ≥ 0.75?}
    T1 -- Yes --> CRIT[CRITICAL]
    T1 -- No --> T2{score ≥ 0.55?}
    T2 -- Yes --> HIGH_RAW[HIGH]
    T2 -- No --> T3{score ≥ 0.35?}
    T3 -- Yes --> MED[MEDIUM]
    T3 -- No --> LOW[LOW]

    HIGH_RAW --> F1{Floor Check\nPrivileged prod access\n+ HIGH dep?}
    F1 -- Yes --> HIGH[HIGH ✓]
    F1 -- No --> HIGH[HIGH]

    MED --> F2{Floor Check\nCritical dep +\nsensitive data?}
    F2 -- Yes --> CRIT
    F2 -- No --> MED2[MEDIUM ✓]

    LOW --> F3{Floor Check\nHighest sensitivity\n+ scale + HIGH dep?}
    F3 -- Yes --> CRIT
    F3 -- No --> LOW2[LOW ✓]

    CRIT --> DEPTH_CRIT[Depth: CRITICAL\nFull investigation\nmandatory sign-off]
    HIGH --> DEPTH_HIGH[Depth: HIGH\nEnhanced\n+ filings + exec posts]
    MED2 --> DEPTH_MED[Depth: MEDIUM\nStandard\nall query categories]
    LOW2 --> DEPTH_LOW[Depth: LOW\nBaseline\nhome page + blog]

    style CRIT fill:#dc2626,color:#fff
    style DEPTH_CRIT fill:#dc2626,color:#fff
    style HIGH fill:#ea580c,color:#fff
    style DEPTH_HIGH fill:#ea580c,color:#fff
```

**Factor keys:** OD = Operational Dependency · DS = Data Sensitivity · PF = Payment-Flow Role · RE = Regulatory Exposure · VL = Volume (log-scaled)

---

## Evidence Scoring & AI Usage Verdict

```mermaid
flowchart TD
    SRC[Source Pages] --> EXT[Extract exact excerpts\nbeautifulsoup + trafilatura]
    EXT --> VAL{Verbatim in source?}
    VAL -- No --> REJ[REJECTED\nfabricated quote]
    VAL -- Yes --> NAT[Classify nature]

    NAT --> N1[SERVICE_INTEGRATED\ndirectness = DIRECT]
    NAT --> N2[PRODUCT_FEATURE\ndirectness = DIRECT]
    NAT --> N3[PARTNER_DEPENDENCY\ndirectness = INFERRED]
    NAT --> N4[INTERNAL_OPERATIONAL_USE\ndirectness = INFERRED]
    NAT --> N5[HIRING_SIGNAL\ndirectness = INDIRECT]
    NAT --> N6[MARKETING_ONLY\n⚠ disqualified]
    NAT --> N7[INDUSTRY_COMMENTARY\n⚠ disqualified]

    N1 & N2 & N3 & N4 & N5 --> STR[Strength Score 0–100\nreliability + directness\n+ service_relevance\n+ recency + specificity\n+ corroboration]

    STR --> VER{Verdict rule}
    VER -- "Single DIRECT ≥ 65\nOR dual independent ≥ 45" --> YES[AI Usage: YES]
    VER -- "Evidence found but\ndoes not meet bar" --> INC[INCONCLUSIVE]
    VER -- "Explicit negative\nstatement from direct source" --> NO[AI Usage: NO]
    VER -- "No meaningful\npublic evidence" --> INC

    style YES fill:#16a34a,color:#fff
    style NO fill:#1d4ed8,color:#fff
    style INC fill:#d97706,color:#fff
    style REJ fill:#9ca3af,color:#fff
    style N6 fill:#9ca3af,color:#fff
    style N7 fill:#9ca3af,color:#fff
```

---

## Data Model

```mermaid
erDiagram
    WorkbookImport ||--o{ Vendor : "contains"
    WorkbookImport ||--o{ AssessmentRun : "triggers"
    AssessmentRun ||--o{ Assessment : "produces"
    Vendor ||--o{ Assessment : "assessed in"

    Assessment ||--o{ Evidence : "has"
    Assessment ||--o{ Source : "uses"
    Assessment ||--o{ RiskFactor : "scores"
    Assessment ||--o{ Recommendation : "generates"
    Assessment ||--o{ AnalystReview : "reviewed by"

    Evidence }o--|| Source : "excerpted from"

    WorkbookImport {
        uuid id PK
        string filename
        string status
        datetime uploaded_at
    }
    Vendor {
        uuid id PK
        string vendor_ref
        string name
        string category
        string operational_dependency
        string data_classification
    }
    Assessment {
        uuid id PK
        string status
        string stage
        string criticality_tier
        float criticality_score
        string ai_usage
        float ai_confidence
        string risk_class
        float risk_score
        string review_status
    }
    Evidence {
        uuid id PK
        string nature
        string exact_excerpt
        string validation_status
        float strength_score
        string strength_level
    }
    AuditEvent {
        uuid id PK
        string event_type
        string actor
        json payload
        datetime created_at
    }
```

---

## Quick start (local)

Prerequisites: Python 3.12+, Node.js 22+, Docker, and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started).

```bash
# 1. Local Supabase (Auth + Postgres). Prints the URL, keys and JWT secret.
supabase start
supabase status

# 2. API
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env        # fill SUPABASE_JWT_SECRET from `supabase status`
alembic upgrade head        # creates the schema in the local Supabase database
uvicorn app.main:app --port 8000 --reload

# 3. Web app (new terminal)
cd frontend
npm install
cp .env.example .env.local  # fill NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from `supabase status`
npm run dev
```

Open http://localhost:3000, create an account, create a workspace, then upload `sample_data/Meridian_Vendor_Input.xlsx` (also downloadable from the Imports page) and start an assessment.

Local Supabase confirms emails automatically. Emails it would send (magic links, resets) appear in its local inbox at http://127.0.0.1:54324.

---

## Deploy to Vercel + Supabase

1. **Create a Supabase project**, or reuse one you already have: every MAVIRA table lives in its own `mavira` schema, so it can share a database with other apps. In *Authentication > URL Configuration*, set the Site URL to your Vercel domain and add `https://YOUR-DOMAIN/auth/callback` to the redirect URLs.
2. **Create the schema** once, either:
   - `supabase link --project-ref YOUR-REF && supabase db push` (applies `supabase/migrations`), or
   - paste `supabase/migrations/20261222000000_mavira_schema.sql` into the SQL editor, or
   - `cd backend && DB_SCHEMA=mavira DATABASE_URL=<session pooler or direct URL> alembic upgrade head`.
3. **Create a Vercel project** from this repository (root directory: the repo root, so `vercel.json` defines the `web` and `api` services). Vercel Services is in beta on all plans.
4. **Set the environment variables** listed in [`.env.example`](.env.example) for Production (and Preview if you use it). The essentials:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`), `SUPABASE_URL`, `DATABASE_URL` (transaction pooler, port 6543), `ENVIRONMENT=production`, `WORKER_MODE=serverless`, `DB_POOL=null`, `DB_SCHEMA=mavira`, `API_KEY` and `MAVIRA_API_KEY` (same random value), `CRON_SECRET` (random, 16+ characters).
   `BACKEND_URL` is set automatically by the service binding.
5. **Deploy.** The schedule `mavira-sweep` in `vercel.json` starts in production automatically.

If you would rather deploy without Services, create two Vercel projects from the same repo: one with root `backend` (FastAPI is detected), one with root `frontend`, and set `BACKEND_URL` on the web project to the API project's URL. The API still requires `API_KEY` and a signed-in user, so being public is safe; add the `/cron/sweep` schedule to the web project.

Limits to know: Vercel function bodies are capped at 4.5 MB, so uploads are limited to 4 MB (`MAX_UPLOAD_MB`). In `OSINT_MODE=LIVE` a single vendor can take minutes; keep the run page open or let the sweep finish it.

---

## Using the application

1. Sign up and create a workspace (you become its Admin).
2. **Imports:** drop a vendor workbook. MAVIRA checks the sheet, header row and columns, and lists each vendor.
3. **Start assessment:** watch each vendor move through twelve pipeline stages live.
4. **Overview:** portfolio stats, risk and AI-usage charts, a searchable, filterable vendor table.
5. **Assessment detail:** why the criticality, how AI is used, named providers, recommended actions, every evidence excerpt (open it inside its source), the nine risk categories and the sources and searches behind the verdict.
6. **Review:** Reviewers approve or override (with a reason); Analysts can request a reassessment, which starts a new run. Generated results are never overwritten.
7. **Export** the completed workbook (Excel) or JSON.
8. **Settings:** rename the workspace, change roles, create single-use invite links (bound to the invitee's email, valid 7 days), clear data, or leave.

---

## Configuration

See [`.env.example`](.env.example) (Vercel), [`backend/.env.example`](backend/.env.example) and [`frontend/.env.example`](frontend/.env.example) (local).

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | local Postgres | `postgres://` and `postgresql://` URLs are accepted. Supabase pooler URLs (port 6543) turn off prepared statements automatically |
| `AUTH_MODE` | `supabase` | `dev` trusts an `X-Dev-User` header for tests only and is refused when `ENVIRONMENT=production` |
| `SUPABASE_URL` | — | Used to fetch signing keys (JWKS) and check the token issuer |
| `SUPABASE_JWT_SECRET` | — | Only for projects on the legacy shared secret, and for the local CLI stack |
| `WORKER_MODE` | `inline` | `inline` thread, `rq` Redis worker, or `serverless` (Vercel) |
| `DB_POOL` | `default` | `null` opens one connection per request (serverless) |
| `DB_SCHEMA` | — | Postgres schema for MAVIRA's tables, e.g. `mavira`, so one database can serve several apps. Leave empty for the default schema |
| `API_KEY` / `MAVIRA_API_KEY` | — | Shared secret between the web proxy and the API |
| `CRON_SECRET` | — | Bearer secret for `/cron/sweep`; the sweep is disabled without it |
| `STALE_CLAIM_MINUTES` | `15` | A vendor claimed longer than this is retried once, then marked failed |
| `OSINT_MODE` | `DEMO` | `DEMO` cached snapshot, `LIVE` search provider + fetch |
| `SEARCH_PROVIDER` | `none` | `serper`, `tavily` or `brave`, with its API key |
| `LLM_PROVIDER` | `none` | Optional LiteLLM provider; install `requirements-llm.txt` |
| `MAX_UPLOAD_MB` | `4` | Workbook upload cap |
| `ASSESSOR_TEAM` | `Team MAVIRA` | Written to *Assessed By / Date* in the export |

---

## API reference

All routes are under `/api`, need `X-API-Key` when `API_KEY` is set, and (apart from `/health` and `/internal/sweep`) a signed-in user. Workspace routes take an `X-Workspace-Id` header; without it the user's first workspace is used.

| Method | Path | Role | Description |
|---|---|---|---|
| `GET` | `/health` | public | Mode, provider, analyzer, data egress |
| `GET` | `/me` | user | The user and their workspaces |
| `POST` | `/workspaces` | user | Create a workspace (creator becomes Admin) |
| `PATCH` | `/workspace` | Admin | Rename |
| `GET` | `/members` | Viewer | Members, and pending invites for admins |
| `PATCH` / `DELETE` | `/members/{id}` | Admin (or self to leave) | Change role, remove |
| `POST` | `/invites` | Admin | Create an invite link (token returned once) |
| `DELETE` | `/invites/{id}` | Admin | Revoke |
| `POST` | `/invites/preview`, `/invites/accept` | user | Look at and accept an invite (body `{token}`) |
| `POST` | `/imports` | Analyst | Upload a workbook (multipart) |
| `GET` | `/imports`, `/imports/{id}` | Viewer | Imports and their vendors |
| `DELETE` | `/imports/{id}` | Admin | Delete an import and its runs |
| `POST` | `/runs` | Analyst | Start a run |
| `GET` | `/runs`, `/runs/{id}` | Viewer | Runs and per-vendor progress |
| `POST` | `/runs/{id}/advance` | Viewer | Serverless step: assess the next queued vendor |
| `GET` | `/dashboard` | Viewer | Portfolio summary |
| `GET` | `/assessments/{id}` | Viewer | Full assessment detail |
| `POST` | `/assessments/{id}/reviews` | Analyst (reassess) / Reviewer (approve, override) | Record a review |
| `GET` | `/vendors/{id}/history` | Viewer | Every assessment of a vendor |
| `GET` | `/evidence`, `/sources/{id}` | Viewer | Evidence library, stored source text |
| `GET` / `PUT` | `/methodology` | Viewer / Admin | Active methodology and versions; activate a new version |
| `GET` | `/exports/excel`, `/exports/json` | Viewer | Completed workbook, JSON |
| `GET` | `/audit` | Viewer | Append-only audit log |
| `POST` | `/workspace/reset` | Admin | Clear the workspace's imports and runs (audit kept) |
| `POST` | `/internal/sweep` | `Bearer CRON_SECRET` | Scheduled sweep |

Interactive docs at http://localhost:8000/api/docs (turned off when `ENVIRONMENT=production`).

---

## Methodology

All weights, thresholds, depth tiers, evidence rules, and recommendation templates live in a single file: [`backend/app/config/methodology.yaml`](backend/app/config/methodology.yaml). Every save through the UI creates a new hashed version; old assessments retain the version they were run against.

### Criticality factors

| Factor | Weight | Basis |
|---|---|---|
| Operational Dependency | 30% | How severely would the business be disrupted if this vendor failed? |
| Data Sensitivity | 25% | Highest classification of data the vendor processes (PII, financial, payment rail) |
| Payment-Flow Role | 15% | Does the vendor sit on the payment processing path? |
| Regulatory Exposure | 15% | Are there direct regulatory obligations tied to this vendor? |
| Data Volume | 15% | Log-scaled record volume; larger footprint = greater blast radius |

**Why these 5 factors?** They map the three classic risk dimensions: *availability impact* (OD), *data impact* (DS + VL), and *compliance impact* (PF + RE) — with weights calibrated so a payment-rail vendor with moderately sensitive data cannot fall below CRITICAL regardless of other scores.

**Thresholds:** CRITICAL ≥ 0.75 · HIGH ≥ 0.55 · MEDIUM ≥ 0.35 · LOW < 0.35

**Escalation floors** (override the weighted score):
- Confirmed critical operational dependency + sensitive data or payment-rail role → **CRITICAL**
- Highest-sensitivity data at scale with HIGH operational dependency → **CRITICAL**
- Privileged production access + HIGH operational dependency → **HIGH** (minimum)

### Evidence strength components

| Component | Weight | What it measures |
|---|---|---|
| Source reliability | 35% | Press release > investor filing > exec post > marketing |
| Directness | 25% | SERVICE_INTEGRATED/PRODUCT_FEATURE > INFERRED > INDIRECT |
| Service relevance | 20% | Does the excerpt name the contracted service specifically? |
| Recency | 10% | Age of the source (documents decay) |
| Specificity | 5% | Named model or technology vs. generic "AI" mention |
| Corroboration | 5% | Independent second source for the same claim |

**AI Usage YES threshold:** Single DIRECT source with strength ≥ 65 **OR** two independent sources each ≥ 45.

### Risk categories

Model Transparency · Data Retention Unknowns · Training Data Use · Third-Party AI Provider Exposure · Agentic Capability Risk · Adversarial Robustness · Contractual Gap · Undisclosed Provider · Regulatory Alignment

Each category scores `base_weight × AI_presence_index`. Unknowns (retention policy, training use, undisclosed providers) are scored at maximum uncertainty and labelled `UNKNOWN / NOT PUBLICLY DISCLOSED` rather than guessed.

### Recommendation priorities

| Priority | Due | Triggered by |
|---|---|---|
| P1 | 15 days | CRITICAL vendor with confirmed AI + sensitive data |
| P2 | 30 days | HIGH vendor with confirmed or unconfirmed AI; or missing contract clauses |
| P3 | 60 days | MEDIUM vendor with AI signals; or vendor questionnaire needed |
| P4 | 90 days | All vendors: model transparency checklist, policy review |

---

## Tests

```bash
cd backend
pytest                                                     # SQLite
TEST_DATABASE_URL=postgresql+psycopg://user:pass@host/db pytest   # Postgres, schema built by the Alembic migrations
cd ../frontend && npm run build                            # type check + production build
```

The suite covers the engines (criticality, depth, evidence strength, usage, risk, recommendations), exact-excerpt validation, workbook parsing, SSRF and upload controls, a worked-example calibration, a full API flow (upload → run → evidence checked against source → review/override/reassess → Excel and JSON export → audit), and the SaaS layer: sign-in required, workspace isolation, role enforcement, invite rules (email-bound, single use, expiry, hashed token), last-admin protection, serverless run advancement under concurrent callers, stale-claim retry, the sweep secret, and Supabase token verification (HS256 and ES256 via JWKS, wrong key, audience, issuer, expiry, `alg: none`, anon role).

---

## Security

- **Identity:** Supabase Auth; the API verifies every access token itself. Roles live in `workspace_members`; client headers cannot raise them.
- **Isolation:** every lookup checks the object's workspace and answers 404 otherwise. Source pages are a shared cache of public content, readable only through an assessment of your own workspace.
- **Database:** RLS on for all tables with no policies; the anon and authenticated keys cannot read anything through the Data API.
- **Web proxy:** same-origin only for writes (Origin and Sec-Fetch-Site checks plus a custom header), path traversal refused, `/api/internal/*` not reachable from the browser, backend address and API key never sent to the browser.
- **Invites:** random 256-bit tokens, stored as SHA-256 hashes, bound to the invited email, single use, 7-day expiry, carried in the URL fragment so they never reach server logs.
- **Uploads:** extension and ZIP magic check, size cap, per-user rate limit; parsed with openpyxl (no macros run).
- **Collection:** scheme/port allow-list, private, loopback, link-local and metadata addresses blocked at the socket (DNS rebinding safe), robots.txt honoured, timeouts and size caps.
- **Headers:** CSP, HSTS, frame denial, nosniff, strict referrer policy; generic error bodies with reference ids.
- **Audit trail:** imports, runs, vendors, reviews, methodology changes, exports, team changes and deletions.

---

## Data Egress

| Mode | What leaves the machine |
|---|---|
| DEMO, no LLM (default) | Nothing |
| LIVE | Search queries to the search provider; HTTP GET to public pages |
| LLM enabled | Public page text + vendor name/category/service description to configured model |

No customer data is ever sent: a standard vendor inventory contains only vendor descriptions.

---

## Project structure

```
├── vercel.json                    # Vercel Services: web + api, and the sweep schedule
├── supabase/
│   ├── config.jsonc               # local Supabase stack (supabase start)
│   └── migrations/                # schema as SQL, generated from Alembic
├── backend/                       # FastAPI service
│   ├── app/
│   │   ├── api/deps.py            # identity, workspace and role dependencies
│   │   ├── api/routes/            # core.py (assessments), workspaces.py (team)
│   │   ├── core/auth.py           # Supabase token verification
│   │   ├── config/methodology.yaml
│   │   ├── demo_data/osint_cache.json
│   │   ├── models/                # SQLAlchemy models
│   │   └── services/              # criticality, depth, evidence, extraction, osint,
│   │                              # pipeline, recommendations, review, risk, export
│   ├── alembic/                   # migrations (0001 schema, 0002 workspaces + RLS)
│   └── tests/
├── frontend/                      # Next.js 16 service
│   ├── app/page.tsx               # landing page
│   ├── app/(auth)/                # login, signup, forgot, reset-password
│   ├── app/auth/                  # email-link callbacks
│   ├── app/app/                   # the product: overview, imports, runs, assessments,
│   │                              # evidence, methodology, audit, settings
│   ├── app/api/[...path]/         # same-origin proxy to the API
│   ├── app/cron/sweep/            # scheduled sweep (CRON_SECRET)
│   ├── components/                # design system and app components
│   ├── lib/                       # API client, hooks, Supabase clients
│   └── proxy.ts                   # session refresh and /app guard
├── docs/                          # functional design, architecture, source strategy, demo script
└── sample_data/Meridian_Vendor_Input.xlsx
```

---

## Tech stack

**API:** Python 3.12 · FastAPI · Pydantic v2 · SQLAlchemy 2 · Alembic · PyJWT · httpx · trafilatura · BeautifulSoup4 · openpyxl · PyYAML · LiteLLM (optional)

**Web:** Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS 4 · Supabase SSR · Recharts · Lucide

**Platform:** Vercel (Services, Schedules) · Supabase (Auth, Postgres)

---

## License

MIT
