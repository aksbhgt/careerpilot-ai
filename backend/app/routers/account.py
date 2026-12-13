from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response

from app.auth import CurrentUser, CurrentUserDep
from app.db import get_db

router = APIRouter(prefix="/api", tags=["account"])


@router.get("/me", response_model=CurrentUser)
def read_me(user: CurrentUserDep) -> CurrentUser:
    """Returns the logged-in user."""
    return user


@router.delete("/account", status_code=204)
def delete_account(
    user: CurrentUserDep,
    db: Annotated[object, Depends(get_db)],
) -> Response:
    """Permanently deletes the authenticated user's account."""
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
