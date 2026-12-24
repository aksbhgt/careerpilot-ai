from datetime import datetime, timezone
import contextlib
import hashlib
import html
import httpx
from app.config import get_settings
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.auth import CurrentUser, CurrentUserDep
from app.db import get_db

router = APIRouter(prefix="/api", tags=["account"])


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, max_length=100)
    course: str | None = Field(default=None, max_length=100)
    interested_job_role: str | None = Field(default=None, max_length=100)

    @field_validator("full_name", "course", "interested_job_role")
    @classmethod
    def clean_text(cls, value):
        if value is None:
            return None
        value = value.strip()
        return value or None


def _profile_query(db, user_id: str):
    return (
        db.table("profiles")
        .select("full_name,course,interested_job_role")
        .eq("id", user_id)
    )


def _profile_record(result):
    if not result.data:
        return None
    return result.data[0] if isinstance(result.data, list) else result.data


def _read_auth_full_name(db, user_id: str):
    response = db.auth.admin.get_user_by_id(user_id)
    auth_user = getattr(response, "user", None)
    metadata = getattr(auth_user, "user_metadata", None)
    if str(getattr(auth_user, "id", "")) != user_id or not isinstance(metadata, dict):
        raise RuntimeError("Could not verify Auth user metadata")
    return metadata.get("full_name")


def _write_auth_full_name(db, user_id: str, full_name: str | None):
    response = db.auth.admin.update_user_by_id(
        user_id,
        {"user_metadata": {"full_name": full_name}},
    )
    auth_user = getattr(response, "user", None)
    metadata = getattr(auth_user, "user_metadata", None)
    if (
        str(getattr(auth_user, "id", "")) != user_id
        or not isinstance(metadata, dict)
        or metadata.get("full_name") != full_name
    ):
        raise RuntimeError("Auth full name update could not be verified")


def _restore_profile_changes(db, user_id: str, changes: dict, previous_profile: dict) -> bool:
    previous_values = {field: previous_profile.get(field) for field in changes}
    now = datetime.now(timezone.utc).isoformat()
    try:
        db.table("profiles").update(previous_values).eq("id", user_id).execute()
        restored = _profile_record(_profile_query(db, user_id).execute())
    except Exception:
        return False
    return bool(restored) and all(
        restored.get(field) == value for field, value in previous_values.items()
    )


@router.get("/me", response_model=CurrentUser)
def read_me(user: CurrentUserDep) -> CurrentUser:
    return user


@router.get("/profile")
def read_profile(
    user: CurrentUserDep,
    db: Annotated[object, Depends(get_db)],
):
    try:
        result = _profile_query(db, user.id).execute()
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Profile is temporarily unavailable. Please try again.",
        ) from None

    profile = _profile_record(result)
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found.")

    return {
        "full_name": profile.get("full_name"),
        "course": profile.get("course"),
        "interested_job_role": profile.get("interested_job_role"),
    }


@router.patch("/profile")
def update_profile(
    payload: ProfileUpdate,
    user: CurrentUserDep,
    db: Annotated[object, Depends(get_db)],
):
    changes = payload.model_dump(exclude_unset=True)

    if not changes:
        raise HTTPException(status_code=422, detail="No profile changes provided.")

    if "full_name" in changes:
        try:
            previous_profile = _profile_record(_profile_query(db, user.id).execute())
        except Exception:
            raise HTTPException(
                status_code=503,
                detail="Profile update is temporarily unavailable. Please try again.",
            ) from None
        if not previous_profile:
            raise HTTPException(status_code=404, detail="Profile not found.")
        previous_profile = dict(previous_profile)

        try:
            previous_auth_name = _read_auth_full_name(db, user.id)
        except Exception:
            raise HTTPException(
                status_code=503,
                detail="Profile synchronization is temporarily unavailable. Please try again.",
            ) from None

        try:
            db.table("profiles").update(changes).eq("id", user.id).execute()
            result = _profile_query(db, user.id).execute()
        except Exception:
            if not _restore_profile_changes(db, user.id, changes, previous_profile):
                raise HTTPException(
                    status_code=503,
                    detail="Profile synchronization could not be confirmed. Please try again.",
                ) from None
            raise HTTPException(
                status_code=503,
                detail="Profile update is temporarily unavailable. Please try again.",
            ) from None

        profile = _profile_record(result)
        if not profile:
            if not _restore_profile_changes(db, user.id, changes, previous_profile):
                raise HTTPException(
                    status_code=503,
                    detail="Profile synchronization could not be confirmed. Please try again.",
                )
            raise HTTPException(status_code=404, detail="Profile not found.")

        try:
            _write_auth_full_name(db, user.id, changes["full_name"])
        except Exception:
            profile_restored = _restore_profile_changes(
                db, user.id, changes, previous_profile
            )
            try:
                _write_auth_full_name(db, user.id, previous_auth_name)
                auth_restored = True
            except Exception:
                auth_restored = False

            if (
                not profile_restored
                or not auth_restored
                or previous_profile.get("full_name") != previous_auth_name
            ):
                raise HTTPException(
                    status_code=503,
                    detail="Profile synchronization could not be confirmed. Please try again.",
                ) from None
            raise HTTPException(
                status_code=503,
                detail="Profile synchronization failed. Your previous values were restored. Please try again.",
            ) from None

        return {
            "full_name": profile.get("full_name"),
            "course": profile.get("course"),
            "interested_job_role": profile.get("interested_job_role"),
        }

    try:
        db.table("profiles").update(changes).eq("id", user.id).execute()
        result = _profile_query(db, user.id).execute()
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Profile update is temporarily unavailable. Please try again.",
        ) from None

    profile = _profile_record(result)
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found.")

    return {
        "full_name": profile.get("full_name"),
        "course": profile.get("course"),
        "interested_job_role": profile.get("interested_job_role"),
    }


@router.delete("/account", status_code=204)
def delete_account(
    user: CurrentUserDep,
    db: Annotated[object, Depends(get_db)],
) -> Response:
    try:
        db.auth.admin.delete_user(id=user.id)
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Account deletion is temporarily unavailable. Please try again.",
        ) from None

    return Response(
        status_code=204,
        headers={"Cache-Control": "private, no-store"},
    )
@router.post("/account/email-change-welcome")
async def send_email_change_welcome(
    user: CurrentUserDep,
    db: Annotated[object, Depends(get_db)],
):
    settings = get_settings()
    if not settings.resend_api_key:
        raise HTTPException(status_code=503, detail="Welcome email service is unavailable.")

    # Always use the verified email from Supabase Auth, never client input.
    try:
        response = db.auth.admin.get_user_by_id(user.id)
        auth_user = getattr(response, "user", None)
        recipient = getattr(auth_user, "email", None)
        confirmed_at = getattr(auth_user, "email_confirmed_at", None)

        if str(getattr(auth_user, "id", "")) != user.id:
            raise RuntimeError("Auth user mismatch")
        if not recipient or not confirmed_at:
            raise HTTPException(
                status_code=409,
                detail="Your new email address is not verified yet.",
            )
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="We couldn't verify your email address. Please try again.",
        ) from None

    recipient = recipient.strip()
    if not recipient:
        raise HTTPException(status_code=409, detail="No verified email address is available.")

    # Stable key: retries for this user/address reuse the same Resend idempotency key.
    key_material = f"email-change-welcome:{user.id}:{recipient.lower()}"
    idempotency_key = hashlib.sha256(key_material.encode()).hexdigest()

    try:
        claim = db.rpc(
            "claim_email_change_welcome",
            {
                "p_user_id": user.id,
                "p_recipient_email": recipient,
                "p_idempotency_key": idempotency_key,
            },
        ).execute()

        rows = claim.data or []
        if not rows:
            raise RuntimeError("Email event claim returned no result")
        event = rows[0]
        outcome = event["outcome"]
        event_id = event["event_id"]
        idempotency_key = event["idempotency_key"]
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Welcome email could not be prepared. Please try again.",
        ) from None

    if outcome == "already_sent":
        return {"status": "already_sent"}
    if outcome != "claimed":
        raise HTTPException(
            status_code=503,
            detail="Welcome email is already being processed. Please try again shortly.",
        )

    metadata = getattr(auth_user, "user_metadata", None) or {}
    name = metadata.get("full_name") if isinstance(metadata, dict) else None
    safe_name = html.escape((name or "there").strip() or "there")

    email_html = f"""\
<!doctype html>
<html>
<body style="margin:0;padding:32px 12px;background:#0B0B0D;font-family:Arial,sans-serif;color:#0B0B0D;">
  <div style="max-width:560px;margin:0 auto;background:#F0E8D9;padding:36px 32px;">
    <div style="text-align:center;margin-bottom:18px;">
      <img
        src="{settings.frontend_origin}/email-logo.png"
        alt="CareerPilot AI"
        width="64"
        height="64"
        style="display:inline-block;width:64px;height:64px;border:0;"
      />
    </div>
    <div style="font-size:24px;font-weight:700;letter-spacing:-0.5px;text-align:center;">
      CareerPilot <span style="color:#7A1023;">AI</span>
    </div>
    <div style="height:3px;background:#7A1023;margin:22px 0 28px;"></div>
    <p style="font-size:16px;">Hello {safe_name},</p>
    <h1 style="font-size:26px;line-height:1.25;">Your email has been updated.</h1>
    <p style="font-size:15px;line-height:1.7;color:#514943;">
      Welcome to your updated CareerPilot AI account. Your new email address
      has been successfully verified and is now linked to your account.
    </p>
    <p style="font-size:14px;line-height:1.7;color:#514943;">
      You can continue using CareerPilot AI to improve your resume and prepare
      for your next opportunity.
    </p>
    <div style="margin-top:30px;padding-top:20px;border-top:1px solid #D2C7B8;color:#756A63;font-size:12px;">
      CareerPilot AI · Your next opportunity starts here.
    </div>
  </div>
</body>
</html>
"""
    now = datetime.now(timezone.utc).isoformat()

    # A definite Resend rejection is a delivery failure.
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resend_response = await client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {settings.resend_api_key.get_secret_value()}",
                    "Idempotency-Key": idempotency_key,
                },
                json={
                    "from": "CareerPilot AI <auth@careerpilot-ai.tech>",
                    "to": [recipient],
                    "subject": "Welcome to your updated CareerPilot AI account",
                    "html": email_html,
                },
            )
            resend_response.raise_for_status()
            resend_data = resend_response.json()
    except Exception:
        # Recording the failure marker is best-effort cleanup.
        with contextlib.suppress(Exception):
            db.table("email_change_welcome_events").update(
                {
                    "status": "failed",
                    "locked_until": None,
                    "last_error": "Email delivery failed",
                    "updated_at": now,
                }
            ).eq("id", event_id).execute()

        raise HTTPException(
            status_code=503,
            detail="Your email was changed, but the welcome email couldn't be sent. Please retry.",
        ) from None

    # Resend accepted the message. Never mark it failed just because
    # persisting the successful delivery result fails.
    try:
        db.table("email_change_welcome_events").update(
            {
                "status": "sent",
                "resend_email_id": resend_data.get("id"),
                "sent_at": now,
                "locked_until": None,
                "updated_at": now,
                "last_error": None,
            }
        ).eq("id", event_id).execute()
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Your welcome email was accepted, but its delivery status could not be recorded. Please contact support if needed.",
        ) from None

    return {"status": "sent"}