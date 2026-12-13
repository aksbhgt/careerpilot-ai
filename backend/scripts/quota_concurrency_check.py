"""Proves the database quota lock against your real Supabase project.

Run after applying supabase/ai_quota.sql:
    cd backend && python -m scripts.quota_concurrency_check

It creates one throwaway user, fires parallel reservations at a limit of 5,
expects exactly 5 successes, then deletes the user (all its rows cascade).
It prints only PASS/FAIL lines: no keys, tokens or user data.
"""

import secrets
import sys
import threading
import uuid

from supabase import create_client

from app.config import get_settings

LIMIT = 5
ATTEMPTS = 30


def main() -> int:
    settings = get_settings()

    def client():
        return create_client(settings.supabase_url, settings.supabase_secret_key)

    admin = client()
    email = f"quota-check-{uuid.uuid4().hex[:12]}@example.com"
    created = admin.auth.admin.create_user(
        {"email": email, "password": secrets.token_urlsafe(24), "email_confirm": True}
    )
    user_id = created.user.id
    failures: list[str] = []

    def reserve(db, kind, limit=LIMIT):
        data = db.rpc(
            "reserve_ai_usage",
            {"p_user_id": user_id, "p_kind": kind, "p_limit": limit},
        ).execute().data
        return data[0] if isinstance(data, list) else data

    try:
        outcomes: list[dict] = []
        guard = threading.Lock()
        start = threading.Barrier(ATTEMPTS)

        def worker():
            db = client()
            start.wait()
            result = reserve(db, "interview_generate")
            with guard:
                outcomes.append(result)

        threads = [threading.Thread(target=worker) for _ in range(ATTEMPTS)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        won = [o for o in outcomes if o.get("reserved")]
        print(f"parallel: {len(won)} reserved of {ATTEMPTS} attempts (limit {LIMIT})")
        if len(won) != LIMIT:
            failures.append("parallel reservations did not stop at the limit")

        again = reserve(admin, "interview_generate")
        if again.get("reserved"):
            failures.append("reserved past the limit")

        released = admin.rpc(
            "release_ai_usage", {"p_user_id": user_id, "p_id": won[0]["id"]}
        ).execute().data
        if released is not True:
            failures.append("release did not remove the reservation")
        if not reserve(admin, "interview_generate").get("reserved"):
            failures.append("no room after a release")

        if not reserve(admin, "interview_evaluate", 20).get("reserved"):
            failures.append("kinds are not counted separately")
    finally:
        admin.auth.admin.delete_user(user_id)

    for message in failures:
        print("FAIL:", message)
    print("PASS" if not failures else "FAILED")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
