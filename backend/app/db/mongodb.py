"""MongoDB & MongoDB Atlas connection management."""

from __future__ import annotations

import re
import time
from typing import Any, Optional
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError
from pymongo.server_api import ServerApi

try:
    import certifi
except ImportError:  # pragma: no cover - optional in bare local envs
    certifi = None  # type: ignore[assignment]

from app.core.config import settings

_client: Optional[MongoClient] = None
_indexes_ensured: bool = False
_offline_until_monotonic: float = 0.0
_OFFLINE_CACHE_SECONDS: float = 15.0


def is_atlas_uri(uri: str) -> bool:
    """Return True when MONGODB_URI points to a MongoDB Atlas SRV or TLS cluster."""
    normalized = (uri or "").strip().lower()
    return (
        normalized.startswith("mongodb+srv://")
        or ".mongodb.net" in normalized
        or "tls=true" in normalized
        or "ssl=true" in normalized
    )


def build_mongo_client_kwargs(
    uri: str,
    timeout_ms: int,
) -> dict[str, Any]:
    """Build PyMongo client options compatible with both local MongoDB and MongoDB Atlas."""
    atlas = is_atlas_uri(uri)
    effective_timeout = max(timeout_ms, 8000) if atlas else timeout_ms
    kwargs: dict[str, Any] = {
        "serverSelectionTimeoutMS": effective_timeout,
        "connectTimeoutMS": effective_timeout,
        "retryWrites": True,
        "maxPoolSize": 10,
        "minPoolSize": 0,
    }
    if atlas:
        kwargs["server_api"] = ServerApi("1")
        if certifi is not None:
            kwargs["tlsCAFile"] = certifi.where()
    return kwargs


def _sanitize_mongo_error(detail: str) -> str:
    """Redact credentials if an error string embeds a MongoDB connection URI."""
    return re.sub(r"://[^/@\s]+@", "://***:***@", detail)


def connect_to_mongo() -> None:
    """Initialize the MongoDB client using environment configuration."""
    global _client
    if _client is None:
        kwargs = build_mongo_client_kwargs(
            settings.mongodb_uri,
            settings.mongodb_timeout_ms,
        )
        _client = MongoClient(settings.mongodb_uri, **kwargs)


def close_mongo_connection() -> None:
    """Close the MongoDB client connection on application shutdown."""
    global _client, _indexes_ensured
    if _client is not None:
        _client.close()
        _client = None
    _indexes_ensured = False


def get_database() -> Database:
    """Return the configured MongoDB database instance."""
    if _client is None:
        connect_to_mongo()
    assert _client is not None
    return _client[settings.mongodb_db_name]


def ensure_indexes() -> None:
    """Create idempotent MongoDB indexes for research, opportunities, and reports."""
    global _indexes_ensured
    if _indexes_ensured:
        return
    try:
        db = get_database()
        db["users"].create_index([("user_id", ASCENDING)], unique=True)
        db["users"].create_index([("email", ASCENDING)], unique=True)
        db["research_jobs"].create_index([("research_id", ASCENDING)], unique=True)
        db["research_jobs"].create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
        db["research_jobs"].create_index([("created_at", DESCENDING)])
        db["opportunities"].create_index([("opportunity_id", ASCENDING)], unique=True)
        db["opportunities"].create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
        db["opportunities"].create_index([("research_id", ASCENDING)])
        db["opportunities"].create_index([("created_at", DESCENDING)])
        db["reports"].create_index([("report_id", ASCENDING)], unique=True)
        db["reports"].create_index([("research_id", ASCENDING)], unique=True)
        db["reports"].create_index([("user_id", ASCENDING)])
        _indexes_ensured = True
    except PyMongoError:
        # Non-blocking: DB may be offline at startup; indexes will be retried on write.
        pass


def check_mongo_health() -> dict[str, str]:
    """Ping MongoDB to report connectivity status without blocking startup."""
    global _offline_until_monotonic
    deployment = "atlas" if is_atlas_uri(settings.mongodb_uri) else "local"
    try:
        db = get_database()
        db.command("ping")
        _offline_until_monotonic = 0.0
        return {
            "status": "connected",
            "database": settings.mongodb_db_name,
            "deployment": deployment,
        }
    except PyMongoError as exc:
        _offline_until_monotonic = time.monotonic() + _OFFLINE_CACHE_SECONDS
        return {
            "status": "disconnected",
            "deployment": deployment,
            "detail": _sanitize_mongo_error(str(exc)),
        }


def is_database_reachable() -> bool:
    """Fast reachability check with short offline caching so requests fail over immediately."""
    if time.monotonic() < _offline_until_monotonic:
        return False
    return check_mongo_health()["status"] == "connected"
