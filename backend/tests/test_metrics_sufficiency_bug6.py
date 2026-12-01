"""Regression tests for Bug 6: Data Sufficiency calculation & scoring alignment."""

from __future__ import annotations

import os
from unittest.mock import patch

from app.db.repository import utc_now_iso
from app.research.metrics import calculate_market_metrics
from app.research.schemas import ModuleResult, ModuleStatus, ResearchScope
from app.research.scoring import (
    CUSTOMER_PAIN_ZERO_REVIEWS_BASELINE,
    ScoringConfig,
    calculate_opportunity_scores,
)


def _make_module(
    module: str,
    *,
    status: ModuleStatus = ModuleStatus.COMPLETED,
    data_available: bool = True,
    record_count: int = 5,
    payload: dict | None = None,
    priority: str = "P0",
) -> ModuleResult:
    return ModuleResult(
        module=module,
        source=f"test_{module}",
        priority=priority,  # type: ignore[arg-type]
        status=status,
        data_available=data_available,
        record_count=record_count if data_available else 0,
        raw_data=payload,
        normalized_data=(
            {
                "module": module,
                "source": f"test_{module}",
                "data_present": data_available,
                "record_count": record_count,
                "payload": payload or {"items": [{"id": 1}]},
            }
            if data_available
            else None
        ),
        validation_warnings=[],
        message="ok",
        fetched_at=utc_now_iso(),
    )


def _scope() -> ResearchScope:
    return ResearchScope(
        product_category="Specialty Coffee",
        target_city="Jaipur",
        target_audience="Students",
    )


def test_zero_and_one_valid_dimensions_are_insufficient() -> None:
    """Zero or one valid dimension must mark sufficient_for_full_analysis=False."""
    # Zero valid dimensions (mix of not_configured, failed, and completed-but-empty)
    zero_results = {
        "demand_analysis": _make_module(
            "demand_analysis", status=ModuleStatus.FAILED, data_available=False
        ),
        "competitor_discovery": _make_module(
            "competitor_discovery", status=ModuleStatus.COMPLETED, data_available=False
        ),
        "product_intelligence": _make_module(
            "product_intelligence", status=ModuleStatus.NOT_CONFIGURED, data_available=False
        ),
    }
    zero_metrics = calculate_market_metrics(zero_results, min_required_dimensions=2)
    zero_suff = zero_metrics["data_sufficiency"]
    assert zero_suff["completed_modules"] == 1
    assert zero_suff["modules_with_data"] == 0
    assert zero_suff["empty_modules"] == ["competitor_discovery"]
    assert zero_suff["failed_modules"] == ["demand_analysis"]
    assert zero_suff["available_dimensions_count"] == 0
    assert zero_suff["scoring_sufficient"] is False
    assert zero_suff["sufficient_for_full_analysis"] is False

    zero_score, _ = calculate_opportunity_scores(
        research_id="r0",
        scope=_scope(),
        metrics=zero_metrics,
        config=ScoringConfig(min_required_dimensions=2),
        created_at=utc_now_iso(),
    )
    assert zero_score["status"] == "insufficient_data"

    # Two modules from the SAME dimension (competition) -> still only 1 dimension!
    one_dim_results = {
        "competitor_discovery": _make_module("competitor_discovery", data_available=True),
        "local_competition": _make_module(
            "local_competition", data_available=True, priority="P1"
        ),
        "demand_analysis": _make_module(
            "demand_analysis", status=ModuleStatus.FAILED, data_available=True
        ),  # failed module with stale flag must NOT count!
    }
    one_metrics = calculate_market_metrics(one_dim_results, min_required_dimensions=2)
    one_suff = one_metrics["data_sufficiency"]
    assert one_suff["modules_with_data"] == 2
    assert one_suff["available_dimensions"] == ["competition"]
    assert one_suff["available_dimensions_count"] == 1
    assert one_suff["scoring_sufficient"] is False
    assert one_suff["sufficient_for_full_analysis"] is False
    assert one_metrics["demand_metrics"]["available"] is False

    one_score, _ = calculate_opportunity_scores(
        research_id="r1",
        scope=_scope(),
        metrics=one_metrics,
        config=ScoringConfig(min_required_dimensions=2),
        created_at=utc_now_iso(),
    )
    assert one_score["status"] == "insufficient_data"


def test_two_and_multiple_valid_dimensions_are_sufficient() -> None:
    """Two or more valid dimensions satisfy min_required_dimensions=2 and score cleanly."""
    two_dim_results = {
        "demand_analysis": _make_module(
            "demand_analysis", payload={"interest_index": 72}
        ),
        "product_intelligence": _make_module("product_intelligence"),
    }
    two_metrics = calculate_market_metrics(two_dim_results, min_required_dimensions=2)
    assert two_metrics["data_sufficiency"]["available_dimensions_count"] == 2
    assert two_metrics["data_sufficiency"]["scoring_sufficient"] is True
    assert two_metrics["data_sufficiency"]["sufficient_for_full_analysis"] is True

    two_score, _ = calculate_opportunity_scores(
        research_id="r2",
        scope=_scope(),
        metrics=two_metrics,
        config=ScoringConfig(min_required_dimensions=2),
        created_at=utc_now_iso(),
    )
    assert two_score["status"] == "scored"

    four_dim_results = {
        **two_dim_results,
        "competitor_discovery": _make_module("competitor_discovery"),
        "customer_pain_analysis": _make_module(
            "customer_pain_analysis",
            priority="P1",
            payload={"negative_sentiment_ratio": 0.25},
        ),
    }
    four_metrics = calculate_market_metrics(four_dim_results, min_required_dimensions=2)
    assert four_metrics["data_sufficiency"]["available_dimensions_count"] == 4
    assert four_metrics["data_sufficiency"]["sufficient_for_full_analysis"] is True


def test_changing_env_min_required_dimensions_updates_sufficiency_and_scoring() -> None:
    """Changing SCORING_MIN_REQUIRED_DIMENSIONS must govern both metrics and scoring."""
    two_dim_results = {
        "demand_analysis": _make_module(
            "demand_analysis", payload={"interest_index": 70}
        ),
        "competitor_discovery": _make_module("competitor_discovery"),
    }

    with patch.dict(os.environ, {"SCORING_MIN_REQUIRED_DIMENSIONS": "3"}):
        metrics = calculate_market_metrics(two_dim_results)
        suff = metrics["data_sufficiency"]
        assert suff["min_required_dimensions"] == 3
        assert suff["available_dimensions_count"] == 2
        assert suff["scoring_sufficient"] is False
        assert suff["sufficient_for_full_analysis"] is False

        score_summary, _ = calculate_opportunity_scores(
            research_id="r_env_3",
            scope=_scope(),
            metrics=metrics,
            config=ScoringConfig.from_settings(),
            created_at=utc_now_iso(),
        )
        assert score_summary["status"] == "insufficient_data"

    with patch.dict(os.environ, {"SCORING_MIN_REQUIRED_DIMENSIONS": "2"}):
        metrics = calculate_market_metrics(two_dim_results)
        assert metrics["data_sufficiency"]["min_required_dimensions"] == 2
        assert metrics["data_sufficiency"]["sufficient_for_full_analysis"] is True
        score_summary, _ = calculate_opportunity_scores(
            research_id="r_env_2",
            scope=_scope(),
            metrics=metrics,
            config=ScoringConfig.from_settings(),
            created_at=utc_now_iso(),
        )
        assert score_summary["status"] == "scored"


def test_zero_google_maps_reviews_uses_20_baseline_at_normal_weight() -> None:
    """When sufficiency is met without Maps reviews, customer_pain_points scores 20/100 at normal weight."""
    results = {
        "demand_analysis": _make_module(
            "demand_analysis", payload={"interest_index": 60}
        ),
        "competitor_discovery": _make_module("competitor_discovery", record_count=10),
        "product_intelligence": _make_module("product_intelligence", record_count=20),
    }
    metrics = calculate_market_metrics(results, min_required_dimensions=2)
    assert metrics["customer_pain_metrics"]["available"] is False

    score_summary, _ = calculate_opportunity_scores(
        research_id="r_no_reviews",
        scope=_scope(),
        metrics=metrics,
        config=ScoringConfig(min_required_dimensions=2),
        created_at=utc_now_iso(),
    )
    assert score_summary["status"] == "scored"
    # Confidence reflects only the 3 live dimensions (0.30 + 0.25 + 0.20 = 0.75)
    assert score_summary["confidence"] == 0.75
    pain_dim = score_summary["dimensions"]["customer_pain_points"]
    assert pain_dim["status"] == "scored"
    assert pain_dim["score"] == CUSTOMER_PAIN_ZERO_REVIEWS_BASELINE
    assert pain_dim["weight"] == 0.25
    assert pain_dim["effective_weight"] == 0.25
    assert pain_dim["weighted_contribution"] == round(
        0.25 * CUSTOMER_PAIN_ZERO_REVIEWS_BASELINE, 2
    )
    assert pain_dim["baseline_applied"] is True
