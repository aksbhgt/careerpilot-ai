# Release readiness checklist

Use this checklist before deploying a new version of CareerPilot AI.

## Automated checks

- [ ] Backend unit tests pass (`cd backend && python -m pytest -q`).
- [ ] Frontend tests, lint, and production build pass (`cd frontend && npm test
      && npm run lint && npm run build`).
- [ ] Static analysis and dependency audits pass (`bandit -r app -q`,
      `pip-audit`, `npm audit`) or every remaining finding is documented with
      an owner and review date. See [SECURITY_EXCEPTIONS.md](./SECURITY_EXCEPTIONS.md).
- [ ] Secret scanning reports no findings in the working tree or history.
- [ ] `git diff --check` reports no whitespace errors.

## Environment and configuration

- [ ] Production and staging use separate Supabase projects, backend services,
      and secrets. Never copy staging credentials or data into production.
- [ ] Secrets are stored only in the hosting platform's secret manager or a
      local git-ignored `.env` file. No real values are committed, logged, or
      bundled into the frontend.
- [ ] `APP_ENV=production` on the production backend, so interactive API docs
      are disabled and HSTS is enabled.
- [ ] `FRONTEND_ORIGINS` lists only the exact production browser origins and
      never contains a wildcard.
- [ ] `VITE_API_URL`, `VITE_SUPABASE_URL`, and the backend `SUPABASE_URL`
      point at the same intended environment.
- [ ] `frontend/public/_headers` allows only the intended production API and
      Supabase endpoints in `connect-src`; staging endpoints are excluded.
- [ ] The Supabase publishable key is used in the frontend. A secret or
      legacy `service_role` key must never be present in `VITE_*` variables.
- [ ] Rate limiting and daily AI quota settings are configured, with a unique
      Redis key prefix per environment and provider spending controls reviewed.

## Database and auth

- [ ] Apply reviewed schema/RPC changes in dependency order and confirm RLS,
      policies, grants, and `SECURITY DEFINER` search paths afterward.
- [ ] Verify Supabase Auth Site URL and redirect allow-list settings for the
      production domain.
- [ ] Confirm account deletion and data-retention behavior with a synthetic
      test account.
- [ ] Make and verify an encrypted manual database export before schema
      changes or a release when the hosting plan does not provide automated
      backups. Follow [DATABASE_BACKUP_RECOVERY.md](./DATABASE_BACKUP_RECOVERY.md).

## Deployment verification

- [ ] Build the frontend from the release commit and confirm the artifact uses
      only the intended API and Supabase hosts.
- [ ] Confirm the backend health endpoint and security headers on the deployed
      service.
- [ ] Run a privacy-safe smoke test with a synthetic account: signup consent,
      login, resume upload/analysis, interview practice, and account deletion.
- [ ] Verify HTTPS, privacy/terms routes, and the custom domain redirect
      behavior.
- [ ] Record the release commit, checks performed, and any accepted risks. Do
      not describe staging-backed infrastructure as production-isolated.
