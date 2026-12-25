from __future__ import annotations

import logging
import os
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

_BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api import routes_auth, routes_dashboard, routes_logs
from app.auth import get_cors_origins
from app.db.connection import init_db, is_turso_configured

logger = logging.getLogger(__name__)

DUMBBELL_FAVICON_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="16" fill="#0B0B0D"/>
  <rect x="1.5" y="1.5" width="61" height="61" rx="14.5" stroke="#2C2C2E" stroke-width="2"/>
  <rect x="21" y="29" width="22" height="6" rx="3" fill="#F5F5F7"/>
  <rect x="10" y="18" width="6" height="28" rx="3" fill="#FF453A"/>
  <rect x="16.5" y="22" width="5" height="20" rx="2.5" fill="#FF9500"/>
  <rect x="42.5" y="22" width="5" height="20" rx="2.5" fill="#FF9500"/>
  <rect x="48" y="18" width="6" height="28" rx="3" fill="#FF453A"/>
</svg>
"""


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    try:
        init_db()
    except Exception:
        logger.exception("Database initialization failed during startup.")
        # Avoid killing serverless cold starts when running on Vercel; routes will surface DB errors explicitly.
        if os.getenv("VERCEL") != "1":
            raise
    yield


app = FastAPI(
    title="Fitness Telemetry API",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(routes_auth.router, prefix="/api")
app.include_router(routes_logs.router, prefix="/api")
app.include_router(routes_dashboard.router, prefix="/api")

# Root aliases for convenience while keeping /api as the canonical documented surface.
app.include_router(routes_auth.router, include_in_schema=False)
app.include_router(routes_logs.router, include_in_schema=False)
app.include_router(routes_dashboard.router, include_in_schema=False)


@app.get("/health")
def health_check() -> dict[str, str]:
    """Return service health status."""
    return {"status": "ok"}


@app.get("/api/health")
def api_health_check() -> dict[str, str]:
    """Return service health status and active DB backend."""
    return {"status": "ok", "db": "turso" if is_turso_configured() else "sqlite"}


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Response:
    """Serve the inline dumbbell SVG favicon for FastAPI docs and root routes."""
    return Response(content=DUMBBELL_FAVICON_SVG, media_type="image/svg+xml")
