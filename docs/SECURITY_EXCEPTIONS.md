# Security scan exceptions

This file records narrow, reviewed exceptions to automated dependency scans.
Every exception must name the exact advisory, explain why it is accepted, and
state when it should be removed.

## Pillow 13.0.0 — CVE-2026-137940 / GHSA-rr9w-vmjp-9cg9

- **Recorded:** 24 December 2026
- **Package and version:** `pillow==13.0.0`
- **Dependency path:** transitive runtime dependency of `reportlab==5.1.3`
  (`backend/requirements.txt`); the application does not declare Pillow
  directly.
- **Advisory:** [GHSA-rr9w-vmjp-9cg9](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9)
  / CVE-2026-137940. An integer divide/modulo edge case in Pillow's
  `ImageMath` can crash a process processing a crafted mode-`I` TIFF image.
  The advisory lists no patched version as of the recorded date.
- **Why temporarily accepted:** There is no fixed release to upgrade to, and
  removing ReportLab would break PDF resume export. The backend does not import
  Pillow, `PIL.ImageMath`, or TIFF handling directly; it uses ReportLab for
  server-side PDF generation from structured text, and the upload path accepts
  PDF/DOCX resumes rather than TIFF images. This makes the affected code path
  unlikely to be reachable in the current application.
- **Mitigations and monitoring:**
  - Dependabot monitors the Python dependency graph, including this
    transitive dependency.
  - The weekly and pull-request CI dependency audit runs `pip-audit` with only
    this advisory ignored (`--ignore-vuln CVE-2026-137940`); any new advisory
    fails the job.
  - Re-check Pillow releases and the advisory when Dependabot opens a pull
    request or at least monthly.
- **Removal condition:** Remove the `--ignore-vuln CVE-2026-137940` exception
  and upgrade Pillow (or replace the dependency path) as soon as a patched
  release is available and compatible with the pinned ReportLab version. If
  application code later processes untrusted images, TIFF files, or uses
  Pillow/`ImageMath` directly, reassess this exception immediately.
