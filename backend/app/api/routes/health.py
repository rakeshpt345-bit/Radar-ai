"""Health check routes."""

from fastapi import APIRouter

from app.core.config import settings
from app.db.mongodb import check_mongo_health

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict:
    """Return API service health and MongoDB connectivity status."""
    mongo_status = check_mongo_health()
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.app_env,
        "database": mongo_status,
    }
