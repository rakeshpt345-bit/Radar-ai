"""Version 1 authentication endpoints for JWT issuance and user profile."""

from __future__ import annotations

from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator

from app.api.dependencies import get_current_user, get_repository
from app.core.config import settings
from app.core.security import (
    AuthenticatedUser,
    create_access_token,
    hash_password,
    verify_password,
)
from app.db.repository import DuplicateEmailError, ResearchRepository, utc_now_iso

router = APIRouter(prefix="/v1/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    """User registration payload."""

    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)
    name: str = Field(default="", max_length=100)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        if not isinstance(value, str):
            raise ValueError("Email must be a string.")
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Enter a valid email address.")
        return cleaned

    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, value: str) -> str:
        return value.strip() if isinstance(value, str) else ""


class LoginRequest(BaseModel):
    """User login payload."""

    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower() if isinstance(value, str) else value


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_user(
    payload: RegisterRequest,
    repository: ResearchRepository = Depends(get_repository),
) -> dict:
    """Register a new user and issue an access token."""
    existing = repository.get_user_by_email(payload.email)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user_id = uuid4().hex
    now = utc_now_iso()
    user_doc = {
        "user_id": user_id,
        "email": payload.email,
        "name": payload.name or payload.email.split("@")[0],
        "password_hash": hash_password(payload.password),
        "created_at": now,
    }
    try:
        repository.create_user(user_doc)
    except DuplicateEmailError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc

    token = create_access_token(user_id=user_id, email=payload.email)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": user_id,
            "email": payload.email,
            "name": user_doc["name"],
        },
    }


@router.post("/login")
def login_user(
    payload: LoginRequest,
    repository: ResearchRepository = Depends(get_repository),
) -> dict:
    """Authenticate an existing user (or configured demo account) and issue a JWT Bearer token."""
    user = repository.get_user_by_email(payload.email)

    # Support the single demo credential seamlessly even before manual registration or when DB is offline.
    if (
        user is None
        and settings.demo_login_enabled
        and settings.demo_user_email
        and payload.email == settings.demo_user_email
        and payload.password == settings.demo_user_password
    ):
        demo_doc = {
            "user_id": "demo_user_radar",
            "email": settings.demo_user_email,
            "name": settings.demo_user_name or "RADAR Demo",
            "password_hash": hash_password(settings.demo_user_password),
            "created_at": utc_now_iso(),
        }
        try:
            user = repository.create_user(demo_doc)
        except DuplicateEmailError:
            user = repository.get_user_by_email(settings.demo_user_email)

    if user is None or not verify_password(payload.password, user.get("password_hash", "")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = create_access_token(user_id=user["user_id"], email=user["email"])
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": user["user_id"],
            "email": user["email"],
            "name": user.get("name", ""),
        },
    }


@router.get("/me")
def get_me(
    current_user: AuthenticatedUser = Depends(get_current_user),
    repository: ResearchRepository = Depends(get_repository),
) -> dict:
    """Return the authenticated user's profile."""
    user = repository.get_user_by_id(current_user.user_id)
    if user is None:
        return {
            "user_id": current_user.user_id,
            "email": current_user.email,
            "name": "",
        }
    return {
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user.get("name", ""),
    }
