"""Shared backend configuration loaded from environment variables."""

import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BASE_DIR / ".env")


@dataclass(frozen=True)
class Settings:
    """Application settings for FastAPI, CORS, MongoDB, auth, and LLM synthesis."""

    app_name: str = os.getenv("APP_NAME", "RADAR AI API")
    app_env: str = os.getenv("APP_ENV", "development")
    api_prefix: str = os.getenv("API_PREFIX", "/api")
    cors_origins: tuple[str, ...] = tuple(
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
        ).split(",")
        if origin.strip()
    )
    mongodb_uri: str = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
    mongodb_db_name: str = os.getenv("MONGODB_DB_NAME", "radar_ai")
    mongodb_timeout_ms: int = int(os.getenv("MONGODB_TIMEOUT_MS", "3000"))

    # Scrapingdog API credentials
    scrapingdog_api_key: str = os.getenv("SCRAPINGDOG_API_KEY", "")

    # Configurable opportunity scoring weights & sufficiency threshold
    scoring_weight_demand: float = float(os.getenv("SCORING_WEIGHT_DEMAND", "0.30"))
    scoring_weight_competition: float = float(
        os.getenv("SCORING_WEIGHT_COMPETITION", "0.25")
    )
    scoring_weight_product_availability: float = float(
        os.getenv("SCORING_WEIGHT_PRODUCT_AVAILABILITY", "0.20")
    )
    scoring_weight_customer_pain: float = float(
        os.getenv("SCORING_WEIGHT_CUSTOMER_PAIN", "0.25")
    )
    scoring_min_required_dimensions: int = int(
        os.getenv("SCORING_MIN_REQUIRED_DIMENSIONS", "2")
    )

    # LLM configuration for research report synthesis
    llm_provider: str = os.getenv("LLM_PROVIDER", "openai").strip().lower()
    llm_api_key: str = (
        os.getenv("LLM_API_KEY")
        or os.getenv("OPENAI_API_KEY")
        or os.getenv("GEMINI_API_KEY")
        or ""
    ).strip()
    llm_model: str = os.getenv("LLM_MODEL", "").strip()
    llm_base_url: str = os.getenv(
        "LLM_BASE_URL", "https://api.openai.com/v1"
    ).strip()
    llm_timeout_seconds: int = int(os.getenv("LLM_TIMEOUT_SECONDS", "45"))

    # JWT authentication & research rate limiting (never hardcode secrets)
    jwt_secret_key: str = os.getenv("JWT_SECRET_KEY", "").strip()
    jwt_algorithm: str = os.getenv("JWT_ALGORITHM", "HS256").strip() or "HS256"
    jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "1440"))
    research_rate_limit_max_requests: int = int(
        os.getenv("RESEARCH_RATE_LIMIT_MAX_REQUESTS", "5")
    )
    research_rate_limit_window_seconds: int = int(
        os.getenv("RESEARCH_RATE_LIMIT_WINDOW_SECONDS", "300")
    )


settings = Settings()
