"""Runtime configuration. All secrets come from environment variables only."""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

APP_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "MAVIRA"
    environment: str = "development"

    database_url: str = "postgresql+psycopg://mavira:mavira@localhost:5432/mavira"
    redis_url: str = "redis://localhost:6379/0"

    # inline     = run assessments in a background thread of the API process
    # rq         = enqueue to Redis and let the worker container execute
    # serverless = no background work; runs advance one vendor per request
    #              (POST /api/runs/{id}/advance) plus a scheduled sweep. Use on Vercel.
    worker_mode: str = "inline"
    # null = open a fresh connection per request (serverless + Supabase pooler)
    db_pool: str = "default"               # default | null
    # Postgres schema that holds MAVIRA's tables. Set it (e.g. "mavira") to
    # share one Supabase database with other apps; empty = the default schema.
    db_schema: str | None = None
    auto_create_schema: bool = False       # create tables at startup (SQLite dev only)
    stale_claim_minutes: int = 15          # a vendor claimed longer than this is retried

    # OSINT ----------------------------------------------------------------
    # DEMO = cached OSINT snapshot shipped with the repo (no network)
    # LIVE = configured search provider + live fetching
    osint_mode: str = "DEMO"
    search_provider: str = "none"          # tavily | serper | brave | none
    tavily_api_key: str | None = None
    serper_api_key: str | None = None
    brave_api_key: str | None = None
    fetch_timeout_seconds: float = 12.0
    fetch_max_bytes: int = 3_000_000
    fetch_retries: int = 2
    per_domain_min_interval_seconds: float = 1.5
    user_agent: str = "Team MAVIRA devo1@dropwinggroups.com (third-party risk assessment; respects robots.txt)"
    source_cache_ttl_hours: int = 24 * 7
    demo_step_delay_ms: int = 150          # visible pacing only; 0 in tests

    # LLM ------------------------------------------------------------------
    # none = deterministic rule-based analyzer (no data leaves the environment)
    llm_provider: str = "none"             # none | openai | azure | anthropic | gemini | ollama
    llm_model: str | None = None
    llm_api_base: str | None = None
    llm_temperature: float = 0.0

    # Auth -----------------------------------------------------------------
    # supabase = verify Supabase Auth access tokens (JWKS, or the legacy HS256 secret)
    # dev      = trust an X-Dev-User header (local development and tests only;
    #            refused when ENVIRONMENT=production)
    auth_mode: str = "supabase"
    supabase_url: str | None = None
    supabase_jwt_secret: str | None = None  # only for projects still on the legacy shared secret
    supabase_jwt_audience: str = "authenticated"

    # Security -------------------------------------------------------------
    api_key: str | None = None             # shared key the frontend proxy sends (X-API-Key)
    cron_secret: str | None = None         # bearer secret for the scheduled sweep
    max_upload_mb: int = 4                 # Vercel caps function request bodies at 4.5 MB
    cors_origins: str = "http://localhost:3000"
    upload_rate_per_minute: int = 20

    assessor_team: str = "Team MAVIRA"
    methodology_path: Path = APP_DIR / "config" / "methodology.yaml"
    demo_cache_path: Path = APP_DIR / "demo_data" / "osint_cache.json"


_SCHEMA_RE = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


def normalise_database_url(url: str) -> str:
    """Accept the postgres:// and postgresql:// URLs Supabase hands out."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    s.database_url = normalise_database_url(s.database_url)
    if s.auth_mode.lower() == "dev" and s.environment.lower() == "production":
        raise RuntimeError("AUTH_MODE=dev is not allowed when ENVIRONMENT=production")
    if s.supabase_url:
        s.supabase_url = s.supabase_url.rstrip("/")
    s.db_schema = (s.db_schema or "").strip() or None
    if s.db_schema and not _SCHEMA_RE.match(s.db_schema):
        raise RuntimeError("DB_SCHEMA must be a lowercase identifier like 'mavira'")
    return s
