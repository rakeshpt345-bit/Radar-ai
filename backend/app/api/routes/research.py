"""Version 1 research and history API endpoints (JWT protected & user-scoped)."""

from __future__ import annotations

from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status

from app.api.dependencies import (
    enforce_research_rate_limit,
    get_current_user,
    get_orchestrator,
    get_repository,
)
from app.core.config import settings
from app.core.security import AuthenticatedUser
from app.db.repository import ResearchRepository
from app.research.orchestrator import ResearchOrchestrator, build_initial_research_record
from app.research.schemas import ResearchScope

router = APIRouter(prefix="/v1", tags=["research"])


def _require_owned_job(
    repository: ResearchRepository,
    research_id: str,
    user_id: str,
) -> dict:
    """Fetch a research job and enforce user ownership."""
    job = repository.get_research_job(research_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Research '{research_id}' not found.",
        )
    if job.get("user_id") != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this research job.",
        )
    return job


@router.post("/research", status_code=status.HTTP_202_ACCEPTED)
def start_research(
    payload: ResearchScope,
    background_tasks: BackgroundTasks,
    current_user: AuthenticatedUser = Depends(get_current_user),
    _: None = Depends(enforce_research_rate_limit),
    repository: ResearchRepository = Depends(get_repository),
    orchestrator: ResearchOrchestrator = Depends(get_orchestrator),
) -> dict:
    """Validate inputs, bind user ownership, persist initial job, and schedule execution."""
    research_id = uuid4().hex
    initial_record = build_initial_research_record(
        research_id=research_id,
        scope=payload,
        user_id=current_user.user_id,
    )
    repository.create_research_job(initial_record)

    if settings.run_research_sync:
        completed_record = orchestrator.run_research(research_id) or initial_record
        return {
            "research_id": research_id,
            "status": completed_record.get("status", initial_record["status"]),
            "input": completed_record.get("input", initial_record["input"]),
            "created_at": completed_record.get("created_at", initial_record["created_at"]),
            "message": "Research investigation completed.",
        }

    background_tasks.add_task(orchestrator.run_research, research_id)

    return {
        "research_id": research_id,
        "status": initial_record["status"],
        "input": initial_record["input"],
        "created_at": initial_record["created_at"],
        "message": "Research investigation accepted and scheduled in background.",
    }


@router.get("/research/{research_id}")
def get_research_status(
    research_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repository: ResearchRepository = Depends(get_repository),
) -> dict:
    """Return current status, step progress, and timestamps for an owned research job."""
    job = _require_owned_job(repository, research_id, current_user.user_id)

    return {
        "research_id": job["research_id"],
        "status": job["status"],
        "current_step": job.get("current_step"),
        "modules_status": job.get("modules_status", {}),
        "input": job["input"],
        "opportunity_ids": job.get("opportunity_ids", []),
        "report_id": job.get("report_id"),
        "errors": job.get("errors", []),
        "created_at": job.get("created_at"),
        "updated_at": job.get("updated_at"),
        "started_at": job.get("started_at"),
        "completed_at": job.get("completed_at"),
    }


@router.get("/research/{research_id}/results")
def get_research_results(
    research_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repository: ResearchRepository = Depends(get_repository),
) -> dict:
    """Retrieve complete collected, normalized, metric, and scoring results for an owned job."""
    return _require_owned_job(repository, research_id, current_user.user_id)


@router.get("/history")
def get_research_history(
    limit: int = Query(default=20, ge=1, le=100),
    skip: int = Query(default=0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
    repository: ResearchRepository = Depends(get_repository),
) -> dict:
    """List past and active research investigations belonging to the authenticated user."""
    items = repository.list_research_history(
        limit=limit,
        skip=skip,
        user_id=current_user.user_id,
    )
    formatted = [
        {
            "research_id": item["research_id"],
            "product_category": item["input"]["product_category"],
            "target_city": item["input"]["target_city"],
            "target_audience": item["input"]["target_audience"],
            "status": item["status"],
            "current_step": item.get("current_step"),
            "opportunity_count": len(item.get("opportunity_ids", [])),
            "report_id": item.get("report_id"),
            "created_at": item.get("created_at"),
            "updated_at": item.get("updated_at"),
            "completed_at": item.get("completed_at"),
        }
        for item in items
    ]
    return {
        "items": formatted,
        "count": len(formatted),
        "limit": limit,
        "skip": skip,
    }
