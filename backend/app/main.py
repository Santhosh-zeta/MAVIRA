from __future__ import annotations

import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.routes.core import router
from app.api.routes.workspaces import router as workspace_router
from app.core.config import get_settings
from app.core.logging import configure_logging, get_logger

configure_logging()
log = get_logger("mavira")
settings = get_settings()

@asynccontextmanager
async def lifespan(_: FastAPI):
    # Production schema is managed by Alembic (or the SQL in supabase/migrations).
    # AUTO_CREATE_SCHEMA is a convenience for throwaway SQLite databases.
    if settings.auto_create_schema:
        from app.db.session import engine, Base
        import app.models  # noqa: F401
        Base.metadata.create_all(bind=engine)
    log.info("MAVIRA started", extra={"status": settings.osint_mode})
    yield


_public_docs = settings.environment.lower() != "production"
app = FastAPI(lifespan=lifespan, title="MAVIRA — AI Vendor Intelligence & Risk Assessment", version="2.0.0",
              docs_url="/api/docs" if _public_docs else None,
              openapi_url="/api/openapi.json" if _public_docs else None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                   allow_headers=["Content-Type", "Authorization", "X-API-Key", "X-Workspace-Id"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(StarletteHTTPException)
async def http_error(_: Request, exc: StarletteHTTPException):
    return JSONResponse({"error": exc.detail}, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    fields = [".".join(str(p) for p in e["loc"][1:]) for e in exc.errors()]
    return JSONResponse({"error": "Invalid request", "fields": fields}, status_code=422)


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    ref = uuid.uuid4().hex[:10]
    log.exception("unhandled error", extra={"error": ref})
    return JSONResponse({"error": "Internal error", "reference": ref}, status_code=500)


app.include_router(router)
app.include_router(workspace_router)
