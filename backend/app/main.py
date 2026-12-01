"""FastAPI application entry point for RADAR AI."""

from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import api_router
from app.api.routes.health import router as health_router
from app.core.config import settings
from app.db.mongodb import close_mongo_connection, connect_to_mongo, ensure_indexes
from app.db.repository import DatabaseUnavailableError


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Manage startup and shutdown lifecycle for database resources."""
    connect_to_mongo()
    ensure_indexes()
    yield
    close_mongo_connection()


app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    lifespan=lifespan,
)


@app.exception_handler(DatabaseUnavailableError)
async def database_unavailable_handler(
    _: Request, __: DatabaseUnavailableError
) -> JSONResponse:
    """Return a sanitized 503 response without exposing database internals."""
    return JSONResponse(
        status_code=503,
        content={
            "detail": "Database service is temporarily unavailable.",
        },
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(api_router, prefix=settings.api_prefix)
