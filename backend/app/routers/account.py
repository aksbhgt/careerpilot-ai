from fastapi import APIRouter

from app.auth import CurrentUser, CurrentUserDep

router = APIRouter(prefix="/api", tags=["account"])


@router.get("/me", response_model=CurrentUser)
def read_me(user: CurrentUserDep) -> CurrentUser:
    """Returns the logged-in user. Mainly used to confirm auth works end to end."""
    return user