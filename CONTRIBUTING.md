# Contributing to CareerPilot AI

Thanks for helping improve CareerPilot AI. Please keep changes focused, preserve
existing security boundaries, and avoid committing real user data or secrets.

## Development setup

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
# Fill in local-only values. Never commit backend/.env.
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The backend reads `backend/.env`. Required settings and optional integrations
are listed in `backend/.env.example` and the README.

### Frontend

```bash
cd frontend
npm ci
cp .env.example .env
# Set VITE_* values for your local or development project.
npm run dev
```

Only Supabase publishable/anon keys belong in `VITE_*` variables. Never put a
Supabase secret key, legacy `service_role` key, or provider API key in the
frontend environment or source.

## Checks before opening a pull request

Run the relevant checks from the repository root:

```bash
cd backend
python -m pytest -q
bandit -r app -q
pip-audit -r requirements-dev.txt --ignore-vuln CVE-2026-137940

cd ../frontend
npm test
npm run lint
npm run build
npm audit
```

If `pip-audit` reports a new advisory, do not silently add an ignore. Confirm
whether a patched version exists, upgrade within the normal constraints when
safe, or document the exception in `docs/SECURITY_EXCEPTIONS.md`.

## Pull request expectations

- Target `main` and describe the user-visible change and tests run.
- Add or update tests for behavior changes, including authorization and input
  validation boundaries.
- Preserve user-scoped queries and ownership checks on the backend, RLS
  policies in Supabase SQL, upload limits, and security headers.
- Keep frontend CSP connect sources limited to the intended production API and
  Supabase endpoints; do not add wildcards or staging hosts to the public
  artifact.
- Do not log secrets, prompts, resume text, or provider responses.
- Do not commit `.env` files, keys, database dumps, or backups.
- Report security vulnerabilities privately as described in
  [SECURITY.md](SECURITY.md), not in a public issue.
