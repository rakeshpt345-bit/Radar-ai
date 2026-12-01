"""Research Orchestrator coordinating RADAR AI data collection, scoring, LLM reporting, and storage."""

from __future__ import annotations

from typing import Callable, Optional
from uuid import uuid4

from app.db.repository import ResearchRepository, utc_now_iso
from app.research.llm_report import LLMCaller, LLMConfig, generate_research_report
from app.research.metrics import calculate_market_metrics
from app.research.modules import (
    run_competitor_discovery,
    run_cross_platform_intelligence,
    run_customer_pain_analysis,
    run_demand_analysis,
    run_local_competition,
    run_product_intelligence,
)
from app.research.normalizer import normalize_all_modules
from app.research.schemas import ModuleResult, ModuleStatus, ResearchScope, ResearchStatus
from app.research.scoring import ScoringConfig, calculate_opportunity_scores

ModuleRunner = Callable[[ResearchScope], ModuleResult]

DEFAULT_PIPELINE_STEPS: tuple[tuple[str, ModuleRunner], ...] = (
    ("demand_analysis", run_demand_analysis),
    ("competitor_discovery", run_competitor_discovery),
    ("product_intelligence", run_product_intelligence),
    ("local_competition", run_local_competition),
    ("customer_pain_analysis", run_customer_pain_analysis),
    ("cross_platform_intelligence", run_cross_platform_intelligence),
)


def build_initial_research_record(
    research_id: str,
    scope: ResearchScope,
    user_id: Optional[str] = None,
) -> dict:
    """Construct the initial pending MongoDB document for a new research job."""
    now = utc_now_iso()
    return {
        "research_id": research_id,
        "user_id": user_id,
        "input": scope.model_dump(),
        "status": ResearchStatus.PENDING.value,
        "current_step": "queued",
        "modules_status": {
            name: ModuleStatus.PENDING.value for name, _ in DEFAULT_PIPELINE_STEPS
        },
        "raw_data": {},
        "normalized_data": {},
        "metrics": {},
        "opportunity_scoring": None,
        "opportunity_ids": [],
        "report_id": None,
        "errors": [],
        "created_at": now,
        "updated_at": now,
        "started_at": None,
        "completed_at": None,
    }


class ResearchOrchestrator:
    """Coordinates modular Scrapingdog collectors, normalization, scoring, LLM reporting, and storage."""

    def __init__(
        self,
        repository: Optional[ResearchRepository] = None,
        pipeline_steps: Optional[tuple[tuple[str, ModuleRunner], ...]] = None,
        scoring_config: Optional[ScoringConfig] = None,
        llm_config: Optional[LLMConfig] = None,
        llm_caller: Optional[LLMCaller] = None,
    ) -> None:
        self._repository = repository or ResearchRepository()
        self._pipeline_steps = pipeline_steps or DEFAULT_PIPELINE_STEPS
        self._scoring_config = scoring_config
        self._llm_config = llm_config
        self._llm_caller = llm_caller

    def run_research(self, research_id: str) -> Optional[dict]:
        """Execute the full research workflow including LLM report synthesis."""
        job = self._repository.get_research_job(research_id)
        if job is None:
            return None

        scope = ResearchScope(**job["input"])
        started_at = utc_now_iso()
        modules_status = dict(job.get("modules_status", {}))
        errors: list[dict[str, str]] = list(job.get("errors", []))

        self._repository.update_research_job(
            research_id,
            {
                "status": ResearchStatus.PROCESSING.value,
                "current_step": "initializing",
                "started_at": started_at,
            },
        )

        try:
            module_results: dict[str, ModuleResult] = {}
            raw_data: dict[str, dict] = {}

            # Steps 1-6: Execute each research module sequentially with failure isolation.
            for module_name, runner in self._pipeline_steps:
                modules_status[module_name] = ModuleStatus.PROCESSING.value
                self._repository.update_research_job(
                    research_id,
                    {
                        "current_step": module_name,
                        "modules_status": modules_status,
                    },
                )

                try:
                    result = runner(scope)
                except Exception as exc:  # noqa: BLE001 - isolate module crash
                    result = ModuleResult(
                        module=module_name,
                        source=module_name,
                        priority="P1",
                        status=ModuleStatus.FAILED,
                        data_available=False,
                        record_count=0,
                        raw_data=None,
                        normalized_data=None,
                        validation_warnings=[],
                        message=f"{module_name} crashed unexpectedly.",
                        error=str(exc),
                        fetched_at=utc_now_iso(),
                    )

                module_results[module_name] = result
                modules_status[module_name] = result.status.value
                raw_data[module_name] = {
                    "source": result.source,
                    "priority": result.priority,
                    "status": result.status.value,
                    "message": result.message,
                    "error": result.error,
                    "fetched_at": result.fetched_at,
                    "payload": result.raw_data,
                }
                if result.error:
                    errors.append({"module": module_name, "error": result.error})

            # Step 7: Normalize & validate collected responses.
            self._repository.update_research_job(
                research_id,
                {"current_step": "normalizing_data", "modules_status": modules_status},
            )
            normalized_summary = normalize_all_modules(module_results)

            # Step 8: Calculate market metrics.
            self._repository.update_research_job(
                research_id,
                {"current_step": "calculating_metrics"},
            )
            metrics = calculate_market_metrics(
                module_results,
                min_required_dimensions=(
                    self._scoring_config.min_required_dimensions
                    if self._scoring_config is not None
                    else None
                ),
            )

            # Step 9: Calculate explainable opportunity scores.
            self._repository.update_research_job(
                research_id,
                {"current_step": "scoring_opportunities"},
            )
            scoring_timestamp = utc_now_iso()
            scoring_summary, opportunity_records = calculate_opportunity_scores(
                research_id=research_id,
                scope=scope,
                metrics=metrics,
                config=self._scoring_config,
                created_at=scoring_timestamp,
                user_id=job.get("user_id"),
            )

            # Step 10: Persist collected data, metrics, and opportunities before LLM synthesis.
            self._repository.save_opportunities(opportunity_records)
            opportunity_ids = [item["opportunity_id"] for item in opportunity_records]
            report_id = uuid4().hex

            persisted_job = self._repository.update_research_job(
                research_id,
                {
                    "current_step": "generating_report",
                    "modules_status": modules_status,
                    "raw_data": raw_data,
                    "normalized_data": normalized_summary,
                    "metrics": metrics,
                    "opportunity_scoring": scoring_summary,
                    "opportunity_ids": opportunity_ids,
                    "report_id": report_id,
                    "errors": errors,
                },
            )

            # Step 11: Synthesize evidence-backed 8-section AI report from stored job data.
            report_doc = generate_research_report(
                persisted_job or job,
                report_id=report_id,
                llm_config=self._llm_config,
                llm_caller=self._llm_caller,
            )
            self._repository.save_report(report_doc)
            if report_doc.get("error"):
                errors.append({"module": "llm_report", "error": report_doc["error"]})

            completed_at = utc_now_iso()
            return self._repository.update_research_job(
                research_id,
                {
                    "status": ResearchStatus.COMPLETED.value,
                    "current_step": "completed",
                    "modules_status": modules_status,
                    "raw_data": raw_data,
                    "normalized_data": normalized_summary,
                    "metrics": metrics,
                    "opportunity_scoring": scoring_summary,
                    "opportunity_ids": opportunity_ids,
                    "report_id": report_id,
                    "errors": errors,
                    "completed_at": completed_at,
                },
            )
        except Exception as exc:  # noqa: BLE001 - ensure terminal failed state
            errors.append({"module": "orchestrator", "error": str(exc)})
            return self._repository.update_research_job(
                research_id,
                {
                    "status": ResearchStatus.FAILED.value,
                    "current_step": "failed",
                    "modules_status": modules_status,
                    "errors": errors,
                    "completed_at": utc_now_iso(),
                },
            )
