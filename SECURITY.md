# Security policy

CareerPilot AI handles account, resume, and interview-practice data. Please
report suspected vulnerabilities privately and do not open a public issue with
exploit details or user data.

## Supported versions

The repository is pre-release software; security fixes are applied to the
`main` branch. There are no separately supported release branches yet.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting for this repository when it is
available (**Security** tab → **Report a vulnerability**). If private reporting
is not available, email the maintainer at `aksbhgt@gmail.com` with a subject
such as "CareerPilot AI security report".

Please include:

- the affected component, endpoint, or file;
- steps to reproduce using synthetic accounts and data;
- the potential impact;
- any suggested mitigation or patch.

Do not include real credentials, access tokens, production user data, or
personal resumes. Never test against another person's account or run
destructive or high-volume traffic against the live service.

We will acknowledge the report as soon as practical, investigate it, and keep
you updated on remediation. Please allow time for a fix before public
disclosure.

## Scope

In scope includes authentication and authorization flaws, cross-user data
access, injection, unsafe file handling, CSP or header weaknesses, exposed
credentials, and vulnerable dependencies in this repository. Third-party
services such as Supabase, Google Gemini, Upstash, and the static/backend
hosting providers should also be reported to the relevant provider when the
issue is in their platform.

## Repository safeguards

- Never commit real environment values or secrets. Local `.env` files and
  backup archives must stay out of Git.
- Do not weaken row-level security, service-role ownership checks, upload
  validation, security headers, or CI security gates to make a check pass.
- Known dependency exceptions are tracked in
  [docs/SECURITY_EXCEPTIONS.md](docs/SECURITY_EXCEPTIONS.md).
- See [CONTRIBUTING.md](CONTRIBUTING.md) for development and test commands.
