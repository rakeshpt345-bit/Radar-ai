"""Version 1 opportunity endpoints (JWT protected & user-scoped)."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies import get_current_user, get_repository
from app.core.security import AuthenticatedUser
from app.db.repository import ResearchRepository

router = APIRouter(prefix="/v1", tags=["opportunities"])


@router.get("/opportunities")
def list_opportunities(
    research_id: Optional[str] = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    skip: int = Query(default=0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
    repository: ResearchRepository = Depends(get_repository),
) -> dict:
    """List persisted opportunities belonging to the authenticated user."""
    if research_id:
        job = repository.get_research_job(research_id)
        if job is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Research '{research_id}' not found.",
            )
        if job.get("user_id") != current_user.user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access these opportunities.",
            )

    items = repository.list_opportunities(
        research_id=research_id,
        limit=limit,
        skip=skip,
        user_id=current_user.user_id,
    )
    return {
        "items": items,
        "count": len(items),
        "limit": limit,
        "skip": skip,
    }


@router.get("/opportunities/{opportunity_id}")
def get_opportunity_details(
    opportunity_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repository: ResearchRepository = Depends(get_repository),
) -> dict:
    """Retrieve score breakdown and supporting evidence for an owned opportunity."""
    opportunity = repository.get_opportunity(opportunity_id)
    if opportunity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Opportunity '{opportunity_id}' not found.",
        )
    if opportunity.get("user_id") != current_user.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this opportunity.",
        )
    return opportunity
