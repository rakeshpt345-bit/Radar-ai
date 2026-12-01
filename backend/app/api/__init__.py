"""API router aggregation."""

from fastapi import APIRouter

from app.api.routes.auth import router as auth_router
from app.api.routes.opportunities import router as opportunities_router
from app.api.routes.reports import router as reports_router
from app.api.routes.research import router as research_router

api_router = APIRouter()
api_router.include_router(auth_router)
api_router.include_router(research_router)
api_router.include_router(opportunities_router)
api_router.include_router(reports_router)
