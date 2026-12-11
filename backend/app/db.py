from functools import lru_cache

from supabase import Client, create_client

from app.config import get_settings


@lru_cache
def get_db() -> Client:
    """Shared Supabase client, created on first use.

    SECURITY: this client uses the secret key, which BYPASSES row-level security.
    Every query on user data must filter by the verified user id from
    get_current_user, for example:
        get_db().table("resume_runs").select("*").eq("user_id", user.id)
    Never take a user id from the request body or query string.
    """
    settings = get_settings()
    return create_client(settings.supabase_url, settings.supabase_secret_key)