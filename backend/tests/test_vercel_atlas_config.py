"""Tests for MongoDB Atlas detection, connection options, and Vercel FastAPI entrypoint."""

from __future__ import annotations

from app.db.mongodb import (
    _sanitize_mongo_error,
    build_mongo_client_kwargs,
    is_atlas_uri,
)


def test_atlas_uri_detection_and_client_options() -> None:
    """Atlas SRV/TLS URIs enable ServerApi and serverless pool/timeout defaults."""
    assert is_atlas_uri("mongodb+srv://user:pass@cluster0.abcde.mongodb.net/radar_ai") is True
    assert is_atlas_uri("mongodb://host:27017/?tls=true") is True
    assert is_atlas_uri("mongodb://localhost:27017") is False

    atlas_opts = build_mongo_client_kwargs(
        "mongodb+srv://user:pass@cluster0.abcde.mongodb.net/radar_ai",
        timeout_ms=3000,
    )
    assert atlas_opts["serverSelectionTimeoutMS"] == 8000
    assert atlas_opts["connectTimeoutMS"] == 8000
    assert atlas_opts["maxPoolSize"] == 10
    assert atlas_opts["minPoolSize"] == 0
    assert atlas_opts["retryWrites"] is True
    assert "server_api" in atlas_opts

    local_opts = build_mongo_client_kwargs("mongodb://localhost:27017", timeout_ms=3000)
    assert local_opts["serverSelectionTimeoutMS"] == 3000
    assert "server_api" not in local_opts


def test_mongo_error_sanitization_redacts_credentials() -> None:
    """Credentials embedded in connection error messages must never leak."""
    raw = "Authentication failed for mongodb+srv://admin:SuperSecret99@cluster0.mongodb.net/radar_ai"
    sanitized = _sanitize_mongo_error(raw)
    assert "SuperSecret99" not in sanitized
    assert "admin:" not in sanitized
    assert "mongodb+srv://***:***@cluster0.mongodb.net" in sanitized


def test_vercel_api_entrypoint_exports_fastapi_app() -> None:
    """Vercel serverless entrypoint api/index.py exports FastAPI app with routes."""
    from api.index import app as vercel_app

    route_paths = set((vercel_app.openapi().get("paths") or {}).keys())
    assert "/health" in route_paths
    assert "/api/v1/research" in route_paths


def test_demo_login_and_in_memory_fallback_when_db_offline() -> None:
    """Demo account authenticates cleanly even when MongoDB is unreachable."""
    from unittest.mock import patch
    from fastapi import HTTPException
    from app.api import dependencies as deps
    from app.api.routes.auth import LoginRequest, login_user
    from app.core.config import settings
    from app.core.security import decode_access_token
    from app.db.repository import InMemoryFallbackRepository

    with patch.object(deps, "is_database_reachable", return_value=False):
        repo = deps.get_repository()
        assert isinstance(repo, InMemoryFallbackRepository)

        res = login_user(
            LoginRequest(
                email=settings.demo_user_email,
                password=settings.demo_user_password,
            ),
            repository=repo,
        )
        assert res["user"]["email"] == settings.demo_user_email
        decoded = decode_access_token(res["access_token"])
        assert decoded.email == settings.demo_user_email

        try:
            login_user(
                LoginRequest(
                    email=settings.demo_user_email,
                    password="WrongPassword123",
                ),
                repository=repo,
            )
            raise AssertionError("Expected 401 for wrong demo password")
        except HTTPException as exc:
            assert exc.status_code == 401
