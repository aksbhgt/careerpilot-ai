# CareerPilot AI

**Live site:** https://careerpilot-ai.tech
CareerPilot AI is a web application that helps Indian students and freshers prepare job applications with resume feedback, resume improvement, and interview practice. It is built as a Vite/React frontend with a FastAPI backend and Supabase for authentication and data storage.

**Brand reference:** maroon `#7A1023`, black `#000000`, bone/off-white `#F5F1E8` (use consistently where UI branding is updated).

## Product overview

CareerPilot AI provides a logged-in workspace where users can:

- create an account, confirm email, sign in, reset a password, and manage their profile;
- upload a resume (PDF/DOCX), run AI analysis, generate an improved version, and export results (PDF/DOCX);
- create interview practice sessions, answer questions, receive AI evaluation, and review past sessions;
- manage account details and delete account data from the in-app account page.

The service is intended for users who are 18+ (self-declared during signup). AI-generated outputs are assistive and may be inaccurate; users should review results before relying on them.

## Features currently implemented

### Public / auth
- Landing page, Privacy Policy, Terms of Service, and 404 page.
- Signup/login with Supabase Auth, email confirmation callback, forgot-password and reset-password flows.
- Guest/protected route handling.

### Dashboard
- **Overview:** authenticated dashboard entry point.
- **Resume:** upload resume, list saved resumes, analyze/improve with AI, export PDF/DOCX, and delete resume records.
- **Interview:** create interview sessions (role/level/focus/resume context), submit answers for evaluation, view session history/details, and cancel in-progress sessions.
- **Account:** view/update profile fields, account management actions, and email-change related flow.

### Backend/API
- FastAPI app with health endpoint and routers for account, resume, and interview APIs.
- Supabase JWT verification (JWKS) for authenticated API access.
- Upload size limits, security headers, CORS allowlist, and no-store handling for private interview responses.
- Shared request rate limiting and daily AI token budget support (Upstash Redis REST, when configured).
- Gemini-based AI integrations for resume and interview features (server-side only).

### Data/security
- Supabase Postgres schema/migrations for profiles, resume records, interview sessions, quota/usage, and related RPCs.
- Row-level security (RLS) and user-scoped access patterns are part of the database design; backend service-role access must remain user-scoped in code.
- Legal consent and 18+ eligibility are recorded during signup.

## Tech stack

**Frontend**
- React 19, React Router 7, Vite 8
- Tailwind CSS 4
- Supabase JS client (`@supabase/supabase-js`)
- Motion, canvas-confetti, Fontsource fonts
- Oxlint (lint), Node built-in test runner (`node --test`)

**Backend**
- Python, FastAPI, Uvicorn
- Pydantic / pydantic-settings
- Supabase Python client + PostgREST/RPC
- PyJWT + cryptography (JWT/JWKS verification)
- httpx
- pypdf / python-docx / reportlab (resume parsing/export)

**Data / infrastructure**
- Supabase (Auth + Postgres + RPC/migrations)
- Upstash Redis REST (rate limiting / AI daily token budget, optional by env)
- Google Gemini API (AI provider, server-side)
- Static frontend build (Vite) with security headers via `frontend/public/_headers`

## Architecture overview

```text
Browser (React/Vite)
  ├─ Supabase Auth (session/JWT) ───────────────> Supabase Auth
  └─ API requests (Bearer JWT) ──────────────────> FastAPI backend
                                                        ├─ verifies Supabase JWT (JWKS)
                                                        ├─ reads/writes data via Supabase Postgres/RPC
                                                        ├─ enforces limits/rate/budget controls
                                                        └─ calls Gemini for AI features (when requested)

Supabase Postgres stores app data (profiles, resumes, interview sessions, usage/quota records).
The frontend uses the Supabase publishable key; privileged Supabase/service credentials are backend-only.
```

## Repository layout

- `frontend/` — React/Vite app (pages, components, tests, static headers).
- `backend/` — FastAPI app, routers, AI integration, tests, staging test scripts.
- `supabase/` — SQL schema/RPC files and timestamped migrations.
- `docs/` — operational/release documentation.

## Local development setup

### Prerequisites
- Node.js + npm
- Python 3.12+ (project currently uses a local virtualenv in development)
- Supabase project credentials (staging/dev project)
- Gemini API key (only for AI features)

### 1) Frontend

```bash
cd frontend
npm install
cp .env.example .env
# set required VITE_* values in frontend/.env (and optionally frontend/.env.local for local overrides)
npm run dev
```

Vite is configured for `http://localhost:5173` with `strictPort: true`.

### 2) Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
# set required backend environment variables in backend/.env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Health check:

```bash
curl http://127.0.0.1:8000/health
```

### 3) Database (Supabase)

- SQL files in `supabase/` and migrations in `supabase/migrations/` define schema/RPC changes.
- Apply migrations/schema changes using your normal Supabase workflow for the target project.
- Do not copy production data into staging. Do not disable RLS or weaken security policies.

## Environment variables (names only)

Do not commit real values. Keep secrets in local env files or deployment secret managers.

### Frontend (`frontend/.env.example`)
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_API_URL`

### Backend (`backend/.env.example`)
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `FRONTEND_ORIGINS` (comma-separated exact origins; `FRONTEND_ORIGIN` is also supported for a single origin)
- `MAX_UPLOAD_MB`
- `APP_ENV`
- `RATE_LIMIT_KEY_PREFIX`
- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `AI_DAILY_TOKEN_BUDGET`
- Optional: `RESEND_API_KEY`, `RATE_LIMIT_ENABLED`, `RATE_LIMIT_REQUESTS_PER_MINUTE`,
  `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `AI_TIMEOUT_S`,
  `AI_MAX_CONCURRENCY`

### Backend staging template (`backend/.env.staging.example`)
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `STAGING_PROJECT_REF`
- `FRONTEND_ORIGINS` (commented placeholder; exact deployed staging origins only)
- `RATE_LIMIT_KEY_PREFIX`
- `AI_DAILY_TOKEN_BUDGET`
- Optional: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RESEND_API_KEY`

Additional backend settings exist in code (e.g. timeout/concurrency/rate-limit/budget tuning). Configure only the variables required for your environment and keep secrets private. The `.env.example` files contain empty or local-development placeholders only and must never be filled with real credentials in a commit.

## Testing and build commands

### Frontend
```bash
cd frontend
npm test
npm run lint
npm run build
```

### Backend
```bash
cd backend
.venv/bin/python -m pytest -q
```

Focused backend tests (example):
```bash
cd backend
.venv/bin/python -m pytest -q tests/test_interview_sessions.py
```

## Deployment overview

- **Frontend:** static Vite build (`frontend/dist`); repository includes `frontend/public/_headers` for CSP/security headers in compatible static hosting setups.
- **Backend:** FastAPI service run with Uvicorn (production settings disable public docs/OpenAPI).
- **Database/Auth:** Supabase project (Auth + Postgres + RPC). Use separate staging/production projects and environment-specific secrets.
- **Release safety:** follow [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md) and verify staging/production isolation before any production deployment claim.

## Security, privacy, and eligibility

- **18+ only:** users confirm eligibility by self-declaration during signup.
- **No secrets in source:** never commit `.env` files, API keys, service-role keys, or tokens. CI secret scanning checks the working tree and Git history.
- **Auth & authorization:** backend verifies Supabase JWTs; data access must remain user-scoped.
- **Privacy:** resume/interview/profile data is processed to provide requested features; see `frontend/src/pages/PrivacyPolicy.jsx` and `frontend/src/pages/TermsOfService.jsx` for the in-app legal text.
- **AI caution:** AI outputs can be incomplete or incorrect and are not legal, financial, or recruitment guarantees.
- **Operational caution:** do not weaken RLS, expose service-role credentials to the frontend, or copy production data into staging.
- **Reporting a vulnerability:** please do not open a public issue for security problems. Follow [SECURITY.md](SECURITY.md) for private reporting instructions.

## CI and dependency monitoring

- GitHub Actions runs backend tests, Bandit, `pip-audit`, frontend tests, Oxlint, the production build, `npm audit`, and Gitleaks secret scanning on pull requests to `main`, pushes to `main`, and a weekly schedule.
- Workflows use read-only repository permissions, cancel superseded runs, pin third-party actions to full commit SHAs, and do not deploy or use repository secrets.
- Dependabot monitors Python (`backend/`), npm (`frontend/`), and GitHub Actions dependencies.
- Known dependency exceptions, including the Pillow advisory with no patched upstream release, are documented in [docs/SECURITY_EXCEPTIONS.md](docs/SECURITY_EXCEPTIONS.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, checks, and pull request expectations. Preserve user-scoped authorization checks, RLS policies, and existing security headers when making changes.

## License

This repository does not currently include a license file, and licensing terms have not been finalized. Contact the repository owner for permission before reusing or redistributing this code.
