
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

    @field_validator("full_name", "course")
    @classmethod
    def clean_text(cls, value):
        if value is None:
            return None
        value = value.strip()
        return value or None


def _profile_query(db, user_id: str):
    return (
        db.table("profiles")
        .select("full_name,course")
        .eq("id", user_id)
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

    if not result.data:
        raise HTTPException(status_code=404, detail="Profile not found.")

    profile = result.data[0] if isinstance(result.data, list) else result.data
    return {
        "full_name": profile.get("full_name"),
        "course": profile.get("course"),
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

    try:
        db.table("profiles").update(changes).eq("id", user.id).execute()
        result = _profile_query(db, user.id).execute()
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Profile update is temporarily unavailable. Please try again.",
        ) from None

    if not result.data:
        raise HTTPException(status_code=404, detail="Profile not found.")

    profile = result.data[0] if isinstance(result.data, list) else result.data
    return {
        "full_name": profile.get("full_name"),
        "course": profile.get("course"),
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
