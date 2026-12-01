"""Version 1 report retrieval endpoint (JWT protected & user-scoped)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.dependencies import get_current_user, get_repository
from app.core.security import AuthenticatedUser
from app.db.repository import ResearchRepository

router = APIRouter(prefix="/v1", tags=["reports"])


@router.get("/reports/{report_id}")
def get_report(
    report_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    repository: ResearchRepository = Depends(get_repository),
) -> dict:
    """Retrieve an owned report record by report_id or research_id."""
    report = repository.get_report(report_id)
    if report is not None:
        if report.get("user_id") != current_user.user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access this report.",
            )
        return report

    # If research exists but hasn't finished yet, expose honest pending state to its owner.
    job = repository.get_research_job(report_id)
    if job is not None:
        if job.get("user_id") != current_user.user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access this report.",
            )
        return {
            "report_id": job.get("report_id"),
            "research_id": job["research_id"],
            "user_id": job.get("user_id"),
            "status": job["status"],
            "llm_generated": False,
            "input": job["input"],
            "executive_summary": None,
            "sections": {},
            "message": (
                f"Research is currently '{job['status']}'. "
                "The report will be available once the pipeline completes."
            ),
            "created_at": job.get("created_at"),
            "updated_at": job.get("updated_at"),
        }

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Report '{report_id}' not found.",
    )
