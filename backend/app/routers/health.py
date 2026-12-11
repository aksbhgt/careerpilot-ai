from fastapi import APIRouter

router = APIRouter(tags=["health"])


# HEAD is allowed too, because free uptime pingers often use it.
@router.api_route("/health", methods=["GET", "HEAD"])
def health() -> dict:
    return {"status": "ok"}