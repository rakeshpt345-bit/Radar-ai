"""FastAPI dependency providers for repository, orchestrator, auth, and rate limiting."""

from __future__ import annotations

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import AuthenticatedUser, decode_access_token
from app.db.mongodb import is_database_reachable
from app.db.repository import ResearchRepository, get_fallback_repository
from app.research.orchestrator import ResearchOrchestrator

_bearer_scheme = HTTPBearer(auto_error=False)
_research_rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.research_rate_limit_max_requests,
    window_seconds=settings.research_rate_limit_window_seconds,
)


def get_repository() -> ResearchRepository:
    """Provide the MongoDB-backed repository, falling back cleanly when DB is down."""
    if not is_database_reachable() and settings.demo_login_enabled:
        return get_fallback_repository()  # type: ignore[return-value]
    return ResearchRepository()


def get_orchestrator(
    repository: ResearchRepository = Depends(get_repository),
) -> ResearchOrchestrator:
    """Provide a ResearchOrchestrator wired to the active repository."""
    return ResearchOrchestrator(repository=repository)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
) -> AuthenticatedUser:
    """Authenticate requests via Bearer JWT and return the active user."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return decode_access_token(credentials.credentials)


def get_research_rate_limiter() -> SlidingWindowRateLimiter:
    """Provide the sliding-window rate limiter for research creation."""
    return _research_rate_limiter


def enforce_research_rate_limit(
    current_user: AuthenticatedUser = Depends(get_current_user),
    rate_limiter: SlidingWindowRateLimiter = Depends(get_research_rate_limiter),
) -> None:
    """Enforce per-user rate limiting on POST /api/v1/research."""
    allowed, retry_after = rate_limiter.check_and_record(current_user.user_id)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Rate limit exceeded. Try again in {retry_after} seconds."
            ),
            headers={"Retry-After": str(retry_after)},
        )
