"""MongoDB connection management."""

from typing import Optional
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError

from app.core.config import settings

_client: Optional[MongoClient] = None
_indexes_ensured: bool = False


def connect_to_mongo() -> None:
    """Initialize the MongoDB client using environment configuration."""
    global _client
    if _client is None:
        _client = MongoClient(
            settings.mongodb_uri,
            serverSelectionTimeoutMS=settings.mongodb_timeout_ms,
        )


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
    try:
        db = get_database()
        db.command("ping")
        return {"status": "connected", "database": settings.mongodb_db_name}
    except PyMongoError as exc:
        return {"status": "disconnected", "detail": str(exc)}
