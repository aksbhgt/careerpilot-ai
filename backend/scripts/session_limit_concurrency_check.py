"""Verify the real Supabase interview-session limit under concurrency."""

import secrets
import sys
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor

from supabase import create_client
from app.config import get_settings

LIMIT = 20
ATTEMPTS = 25


def main() -> int:
    settings = get_settings()

    def client():
        return create_client(settings.supabase_url, settings.supabase_secret_key)

    admin = client()
    email = f"session-check-{uuid.uuid4().hex[:12]}@example.com"
    user_id = None
    failures = []

    try:
        created_user = admin.auth.admin.create_user({
            "email": email,
            "password": secrets.token_urlsafe(24),
            "email_confirm": True,
        })
        user_id = created_user.user.id

        profile = (
            admin.table("profiles")
            .select("plan")
            .eq("id", user_id)
            .limit(1)
            .execute()
        )

        if not profile.data or profile.data[0].get("plan") != "free":
            raise RuntimeError("Temporary account does not have the Free plan")

        barrier = threading.Barrier(ATTEMPTS)

        def create_session():
            db = client()
            barrier.wait(timeout=30)
            result = db.rpc(
                "create_interview_session_with_limit",
                {
                    "p_user_id": user_id,
                    "p_target_role": "Concurrency Test",
                    "p_level": "fresher",
                    "p_focus": "technical",
                    "p_resume_id": None,
                    "p_question_count": 1,
                    "p_questions": [{"text": "Test question"}],
                },
            ).execute()
            data = result.data
            if isinstance(data, list):
                data = data[0] if data else {}
            if not isinstance(data, dict):
                raise RuntimeError("Unexpected RPC response")
            return data

        with ThreadPoolExecutor(max_workers=ATTEMPTS) as pool:
            outcomes = list(pool.map(
                lambda _: create_session(),
                range(ATTEMPTS),
            ))

        successes = [item for item in outcomes if item.get("created") is True]
        rejected = [item for item in outcomes if item.get("created") is False]

        print(f"Concurrent requests: {ATTEMPTS}")
        print(f"Created: {len(successes)}")
        print(f"Rejected: {len(rejected)}")

        if len(successes) != LIMIT:
            failures.append(f"Expected {LIMIT} created sessions")
        if len(rejected) != ATTEMPTS - LIMIT:
            failures.append(f"Expected {ATTEMPTS - LIMIT} rejected requests")
        if any(item.get("limit") != LIMIT for item in outcomes):
            failures.append("Unexpected limit in RPC response")

        stored = (
            admin.table("interview_sessions")
            .select("id", count="exact")
            .eq("user_id", user_id)
            .execute()
        )
        stored_count = stored.count if stored.count is not None else len(stored.data)
        print(f"Sessions stored: {stored_count}")

        if stored_count != LIMIT:
            failures.append(f"Expected exactly {LIMIT} stored sessions")

    except Exception as exc:
        failures.append(f"Test execution failed: {type(exc).__name__}")

    finally:
        if user_id:
            try:
                admin.auth.admin.delete_user(user_id)
                remaining = (
                    admin.table("interview_sessions")
                    .select("id", count="exact")
                    .eq("user_id", user_id)
                    .execute()
                )
                remaining_count = (
                    remaining.count if remaining.count is not None
                    else len(remaining.data)
                )
                print(f"Sessions remaining after cleanup: {remaining_count}")
                if remaining_count != 0:
                    failures.append("Temporary user's sessions were not fully cleaned up")
            except Exception as exc:
                failures.append(f"Cleanup failed: {type(exc).__name__}")

    for failure in failures:
        print("FAIL:", failure)

    print("PASS" if not failures else "FAILED")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
