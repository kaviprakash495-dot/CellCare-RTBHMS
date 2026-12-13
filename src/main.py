
from collections import defaultdict, deque

import logging
import os
import threading
import time

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.middleware.base import BaseHTTPMiddleware

from src.api.auth import router as auth_router
from src.api.battery_health import router as battery_health_router
from src.api.dealership import router as dealership_router
from src.api.intelligence import router as intelligence_router
from src.api.predictions import router as predictions_router
from src.api.telemetry import router as telemetry_router

from src.database.connection import SessionLocal
from src.ml.predictor import load_model_artifacts


load_dotenv()

APP_NAME = os.getenv("APP_NAME", "CellCare")
APP_VERSION = os.getenv("APP_VERSION", "1.0.0")
APP_ENV = os.getenv("APP_ENV", "development").strip().lower()

DEBUG = os.getenv("DEBUG", "false").strip().lower() == "true"

# API documentation is disabled by default in production.
# Set ENABLE_API_DOCS=true to enable it explicitly.
ENABLE_API_DOCS = (
    os.getenv("ENABLE_API_DOCS", "false").strip().lower() == "true"
)

docs_enabled = (
    DEBUG
    or APP_ENV != "production"
    or ENABLE_API_DOCS
)


logging.basicConfig(
    level=logging.DEBUG if DEBUG else logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)

logger = logging.getLogger("cellcare.api")


def _parse_cors_origins() -> list[str]:
    raw = os.getenv(
        "CORS_ORIGINS",
        (
            "http://localhost:5173,"
            "http://127.0.0.1:5173,"
            "http://localhost:4173,"
            "http://127.0.0.1:4173"
        ),
    )

    return [
        origin.strip()
        for origin in raw.split(",")
        if origin.strip()
    ]


class SecurityHeadersMiddleware(BaseHTTPMiddleware):

    async def dispatch(self, request: Request, call_next):

        response = await call_next(request)

        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"

        response.headers["Referrer-Policy"] = (
            "strict-origin-when-cross-origin"
        )

        response.headers["Permissions-Policy"] = (
            "camera=(), microphone=(), geolocation=()"
        )

        if APP_ENV == "production":
            response.headers["Strict-Transport-Security"] = (
                "max-age=31536000; includeSubDomains"
            )

        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Thread-safe in-memory sliding-window rate limiter per client IP."""

    def __init__(self, app):

        super().__init__(app)

        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):

        path = request.url.path

        if path == "/health" or request.method == "OPTIONS":
            return await call_next(request)

        auth_limit = int(
            os.getenv("RATE_LIMIT_AUTH_PER_MIN", "60")
        )

        api_limit = int(
            os.getenv("RATE_LIMIT_API_PER_MIN", "600")
        )

        is_auth = path.startswith("/api/v1/auth/")

        limit = auth_limit if is_auth else api_limit
        bucket_type = "auth" if is_auth else "api"

        client_ip = (
            request.client.host
            if request.client
            else "unknown"
        )

        key = f"{bucket_type}:{client_ip}"

        now = time.monotonic()
        window = 60.0

        with self._lock:

            dq = self._buckets[key]

            while dq and now - dq[0] >= window:
                dq.popleft()

            if len(dq) >= limit:

                retry_after = max(
                    1,
                    int(window - (now - dq[0]))
                )

                return JSONResponse(
                    status_code=429,
                    content={
                        "detail": (
                            "Rate limit exceeded. "
                            "Please retry shortly."
                        )
                    },
                    headers={
                        "Retry-After": str(retry_after)
                    },
                )

            dq.append(now)

        return await call_next(request)


# FastAPI application

app = FastAPI(
    title=APP_NAME,
    description=(
        "CellCare Intelligent EV Battery Health "
        "& Predictive Analytics API"
    ),
    version=APP_VERSION,
    docs_url="/docs" if docs_enabled else None,
    redoc_url="/redoc" if docs_enabled else None,
    openapi_url="/openapi.json" if docs_enabled else None,
)


# Middleware

app.add_middleware(SecurityHeadersMiddleware)

app.add_middleware(RateLimitMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(),
    allow_credentials=True,
    allow_methods=[
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS",
    ],
    allow_headers=[
        "Accept",
        "Authorization",
        "Content-Type",
    ],
)


# API routers

app.include_router(auth_router)
app.include_router(telemetry_router)
app.include_router(battery_health_router)
app.include_router(predictions_router)
app.include_router(intelligence_router)
app.include_router(dealership_router)


# Root endpoint

@app.get("/")
def home():

    return {
        "project": APP_NAME,
        "version": APP_VERSION,
        "environment": APP_ENV,
        "status": "running",
    }


# Health endpoint

@app.get("/health")
def health_check():

    db_ok = False
    ml_ok = False

    db = SessionLocal()

    try:

        db.execute(text("SELECT 1"))
        db_ok = True

    except Exception:

        logger.exception(
            "Database health check failed"
        )

    finally:

        db.close()

    try:

        load_model_artifacts()
        ml_ok = True

    except Exception:

        logger.exception(
            "ML model health check failed"
        )

        ml_ok = False

    if not db_ok:

        return JSONResponse(
            status_code=503,
            content={
                "status": "unhealthy",
                "database": "unavailable",
                "ml_models": (
                    "ready" if ml_ok else "unavailable"
                ),
            },
        )

    return {
        "status": "healthy",
        "database": "connected",
        "ml_models": (
            "ready" if ml_ok else "unavailable"
        ),
    }
