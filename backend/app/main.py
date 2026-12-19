
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.cache_control import NoStoreMiddleware
from app.config import get_settings
from app.errors import register_error_handlers
from app.routers import account, health, interview, resume
from app.security_headers import SecurityHeadersMiddleware
from app.upload_limit import UploadSizeLimitMiddleware


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="CareerPilot AI API",
        # No public API docs in production.
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
        openapi_url=None if settings.is_production else "/openapi.json",
    )

    # Add upload middleware first so CORS wraps it.
    app.add_middleware(
        UploadSizeLimitMiddleware,
        max_file_bytes=settings.max_upload_bytes,
    )

    # Private interview data must never be cached, errors included.
    app.add_middleware(NoStoreMiddleware)

    # CORS must remain inside security headers to add headers to middleware error responses.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_frontend_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["Retry-After"],
        max_age=600,
    )

    # Security headers must wrap CORS, including its preflight responses.
    app.add_middleware(SecurityHeadersMiddleware, production=settings.is_production)

    register_error_handlers(app)

    app.include_router(health.router)
    app.include_router(account.router)
    app.include_router(resume.router)
    app.include_router(interview.router)

    return app


app = create_app()
