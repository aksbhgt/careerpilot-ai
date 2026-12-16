"""Run both concurrency checks using only the validated staging environment."""

import sys

from run_staging_tests import _load_staging_environment


def main() -> int:
    try:
        project_ref = _load_staging_environment()
    except RuntimeError as error:
        print(f"Staging concurrency runner refused to start: {error}", file=sys.stderr)
        return 2

    print(f"Running concurrency checks against staging project {project_ref}.")

    from scripts.quota_concurrency_check import main as check_resume_quota
    from scripts.session_limit_concurrency_check import main as check_sessions

    results = []

    for label, check in (
        ("Resume quota concurrency", check_resume_quota),
        ("Interview session concurrency", check_sessions),
    ):
        print(f"\n===== {label} =====")
        try:
            result = check()
        except Exception as error:
            print(f"FAILED: {label} raised {type(error).__name__}")
            result = 1
        results.append(result)

    print("\n===== CONCURRENCY SUMMARY =====")
    print("PASS" if all(result == 0 for result in results) else "FAILED")
    return 0 if all(result == 0 for result in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
