"""Shared execution wrapper for modular RADAR AI research steps."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Callable, Literal

from app.research.normalizer import normalize_integration_result
from app.research.schemas import IntegrationResult, ModuleResult, ModuleStatus, ResearchScope

IntegrationFetcher = Callable[[ResearchScope], IntegrationResult]


def run_research_module(
    *,
    module: str,
    source: str,
    priority: Literal["P0", "P1", "P2"],
    fetcher: IntegrationFetcher,
    scope: ResearchScope,
) -> ModuleResult:
    """Execute a single research module safely without crashing the orchestrator."""
    try:
        integration_result = fetcher(scope)
        return normalize_integration_result(integration_result)
    except Exception as exc:  # noqa: BLE001 - isolate individual module failures
        return ModuleResult(
            module=module,
            source=source,
            priority=priority,
            status=ModuleStatus.FAILED,
            data_available=False,
            record_count=0,
            raw_data=None,
            normalized_data=None,
            validation_warnings=[],
            message=f"{module} execution failed safely.",
            error=str(exc),
            fetched_at=datetime.now(timezone.utc).isoformat(),
        )
