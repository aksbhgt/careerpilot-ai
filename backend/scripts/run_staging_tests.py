"""Run staging integration tests using only backend/.env.staging."""

import hashlib
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from dotenv import dotenv_values

BACKEND_DIR = Path(__file__).resolve().parents[1]
STAGING_ENV_FILE = BACKEND_DIR / ".env.staging"
STAGING_TESTS_DIR = BACKEND_DIR / "staging_tests"
# SHA-256 of the authorized staging project ref; keeps the exact allow-list
# without embedding the project identifier in the public repository.
EXPECTED_STAGING_PROJECT_REF_SHA256 = (
    "3d9a41f8b05a6d798931f34cdca207ee1218e4168ec334bde75819799b07f85d"
)

# Ensure backend modules are importable when this script is run directly.
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def _load_staging_environment() -> str:
    if not STAGING_ENV_FILE.is_file():
        raise RuntimeError(
            "Missing backend/.env.staging. Copy backend/.env.staging.example "
            "and enter the staging-only values."
        )

    values = dotenv_values(STAGING_ENV_FILE)
    required = ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "STAGING_PROJECT_REF")
    missing = [name for name in required if not values.get(name, "").strip()]
    if missing:
        raise RuntimeError(
            "Missing required staging settings: " + ", ".join(missing)
        )

    project_ref = values["STAGING_PROJECT_REF"].strip()
    if not re.fullmatch(r"[a-z0-9-]+", project_ref):
        raise RuntimeError("STAGING_PROJECT_REF has an invalid format.")
    if (
        hashlib.sha256(project_ref.encode("utf-8")).hexdigest()
        != EXPECTED_STAGING_PROJECT_REF_SHA256
    ):
        raise RuntimeError(
            "STAGING_PROJECT_REF does not match the authorized staging project."
        )

    parsed_url = urlparse(values["SUPABASE_URL"].strip())
    if (
        parsed_url.scheme != "https"
        or parsed_url.hostname != f"{project_ref}.supabase.co"
        or parsed_url.path not in ("", "/")
        or parsed_url.query
        or parsed_url.fragment
    ):
        raise RuntimeError(
            "SUPABASE_URL must be the HTTPS Supabase URL matching "
            "STAGING_PROJECT_REF."
        )

    for name, value in values.items():
        if value is not None:
            os.environ[name] = value

    # Make the application's settings loader read this file, not backend/.env.
    from app.config import Settings

    Settings.model_config["env_file"] = STAGING_ENV_FILE

    return project_ref


def main() -> int:
    try:
        project_ref = _load_staging_environment()
    except RuntimeError as error:
        print(f"Staging test runner refused to start: {error}", file=sys.stderr)
        return 2

    if not STAGING_TESTS_DIR.is_dir():
        print(
            "Staging test runner refused to start: backend/staging_tests "
            "does not exist yet.",
            file=sys.stderr,
        )
        return 2

    print(f"Running staging integration tests for project ref {project_ref}.")

    import pytest

    return int(pytest.main(["-q", str(STAGING_TESTS_DIR)]))


if __name__ == "__main__":
    raise SystemExit(main())
