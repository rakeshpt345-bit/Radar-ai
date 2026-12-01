"""Transparent, configurable opportunity scoring engine for RADAR AI."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional
from uuid import uuid4

from app.core.config import settings
from app.research.metrics import resolve_min_required_dimensions
from app.research.schemas import ResearchScope


@dataclass(frozen=True)
class ScoringConfig:
    """Configurable weights and sufficiency rules for opportunity scoring."""

    demand_weight: float = settings.scoring_weight_demand
    competition_weight: float = settings.scoring_weight_competition
    product_availability_weight: float = settings.scoring_weight_product_availability
    customer_pain_weight: float = settings.scoring_weight_customer_pain
    min_required_dimensions: int = settings.scoring_min_required_dimensions
    high_opportunity_threshold: float = 70.0
    moderate_opportunity_threshold: float = 45.0

    @classmethod
    def from_settings(cls) -> "ScoringConfig":
        return cls(
            min_required_dimensions=resolve_min_required_dimensions(),
        )


def _clamp_score(value: float) -> float:
    return round(max(0.0, min(100.0, value)), 2)


def _score_demand_dimension(demand_metrics: dict[str, Any]) -> dict[str, Any]:
    """Score market demand when validated demand evidence is available."""
    if not demand_metrics.get("available"):
        return {
            "status": "insufficient_data",
            "score": None,
            "rationale": "No validated demand data available from Google Trends.",
        }

    interest_index = demand_metrics.get("interest_index")
    record_count = demand_metrics.get("record_count", 0)
    if interest_index is not None:
        score = _clamp_score(float(interest_index))
        rationale = f"Derived from demand interest_index={score}."
    else:
        # Neutral evidence-backed baseline scaled gently by observed signal count.
        score = _clamp_score(min(100.0, 40.0 + min(record_count, 30) * 1.5))
        rationale = (
            f"Derived from {record_count} validated demand signal records "
            "(pending explicit interest_index metric)."
        )

    return {"status": "scored", "score": score, "rationale": rationale}


def _score_competition_dimension(competition_metrics: dict[str, Any]) -> dict[str, Any]:
    """Score competitive headroom (moderate saturation & rating gaps indicate room to win)."""
    if not competition_metrics.get("available"):
        return {
            "status": "insufficient_data",
            "score": None,
            "rationale": "No validated competitor data available from Google Search or Google Maps.",
        }

    online = competition_metrics.get("online_competitor_count") or 0
    local = competition_metrics.get("local_competitor_count") or 0
    total_competitors = online + local

    # Moderate saturation penalty so active category volume doesn't crush real city headroom.
    raw_score = 88.0 - min(total_competitors, 40) * 0.45
    avg_rating = competition_metrics.get("average_local_rating")
    if avg_rating is not None and avg_rating < 4.7:
        raw_score += (4.7 - avg_rating) * 15.0

    score = _clamp_score(raw_score)
    rating_note = f", avg local rating={avg_rating}" if avg_rating is not None else ""
    rationale = (
        f"Evaluated {total_competitors} competitor records "
        f"(online={online}, local={local}{rating_note})."
    )
    return {"status": "scored", "score": score, "rationale": rationale}


def _score_product_dimension(product_metrics: dict[str, Any]) -> dict[str, Any]:
    """Score product opportunity using catalog whitespace, stockouts, and brand concentration."""
    if not product_metrics.get("available"):
        return {
            "status": "insufficient_data",
            "score": None,
            "rationale": "No validated product availability data from Blinkit or Instamart.",
        }

    primary = product_metrics.get("primary_platform_product_count") or 0
    cross = product_metrics.get("cross_platform_product_count") or 0
    total_products = primary + cross
    oos_ratio = product_metrics.get("out_of_stock_ratio")
    unique_brands = product_metrics.get("unique_brand_count")

    # High SKU presence confirms active quick-commerce demand; low SKU count shows whitespace.
    if total_products <= 25:
        raw_score = 72.0 + (25 - total_products) * 0.7
    else:
        raw_score = 70.0 - min(15.0, (total_products - 25) * 0.2)

    notes: list[str] = [f"primary={primary}", f"cross_platform={cross}"]
    if oos_ratio is not None and oos_ratio > 0:
        raw_score += min(25.0, oos_ratio * 45.0)
        notes.append(f"out_of_stock={round(oos_ratio * 100, 1)}%")
    if unique_brands is not None and total_products >= 10 and unique_brands <= 6:
        raw_score += 10.0
        notes.append(f"concentrated_brands={unique_brands}")

    score = _clamp_score(raw_score)
    rationale = f"Evaluated {total_products} product listings ({', '.join(notes)})."
    return {"status": "scored", "score": score, "rationale": rationale}


CUSTOMER_PAIN_ZERO_REVIEWS_BASELINE = 50.0


def _score_customer_pain_dimension(pain_metrics: dict[str, Any]) -> dict[str, Any]:
    """Score customer pain opportunity from critical reviews and dissatisfaction ratio."""
    if not pain_metrics.get("available"):
        return {
            "status": "insufficient_data",
            "score": None,
            "rationale": "No validated customer review data available from Google Maps Reviews.",
        }

    neg_ratio = pain_metrics.get("negative_sentiment_ratio")
    review_count = pain_metrics.get("review_count") or 0
    if neg_ratio is None and review_count <= 0:
        return {
            "status": "insufficient_data",
            "score": None,
            "rationale": "Google Maps returned 0 customer reviews for sentiment evaluation.",
        }

    if neg_ratio is not None:
        # Scale dissatisfaction meaningfully: 25% negative reviews -> 55/100, 50% -> 85/100.
        score = _clamp_score(25.0 + float(neg_ratio) * 120.0)
        rationale = (
            f"Derived from {round(float(neg_ratio) * 100, 1)}% negative reviews "
            f"across {review_count} sampled reviews."
        )
    else:
        score = _clamp_score(min(100.0, 45.0 + min(review_count, 40) * 1.0))
        rationale = (
            f"Derived from {review_count} validated review records "
            "(pending sentiment ratio metric)."
        )
    return {"status": "scored", "score": score, "rationale": rationale}


def calculate_opportunity_scores(
    *,
    research_id: str,
    scope: ResearchScope,
    metrics: dict[str, Any],
    config: Optional[ScoringConfig] = None,
    created_at: str,
    user_id: Optional[str] = None,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Compute explainable opportunity scores; refuse arbitrary scores if evidence is lacking."""
    cfg = config or ScoringConfig.from_settings()

    dimensions_raw = {
        "market_demand": (
            cfg.demand_weight,
            _score_demand_dimension(metrics.get("demand_metrics", {})),
        ),
        "competition": (
            cfg.competition_weight,
            _score_competition_dimension(metrics.get("competition_metrics", {})),
        ),
        "product_availability": (
            cfg.product_availability_weight,
            _score_product_dimension(metrics.get("product_metrics", {})),
        ),
        "customer_pain_points": (
            cfg.customer_pain_weight,
            _score_customer_pain_dimension(metrics.get("customer_pain_metrics", {})),
        ),
    }

    total_configured_weight = sum(weight for weight, _ in dimensions_raw.values())
    scored_dimensions = {
        name: (weight, result)
        for name, (weight, result) in dimensions_raw.items()
        if result["status"] == "scored" and result["score"] is not None
    }

    dimensions_output: dict[str, Any] = {}
    for name, (weight, result) in dimensions_raw.items():
        dimensions_output[name] = {
            "weight": weight,
            "status": result["status"],
            "score": result["score"],
            "rationale": result["rationale"],
        }

    available_count = len(scored_dimensions)
    if available_count < cfg.min_required_dimensions or total_configured_weight <= 0:
        missing = [
            name
            for name, (_, res) in dimensions_raw.items()
            if res["status"] != "scored"
        ]
        scoring_summary = {
            "status": "insufficient_data",
            "overall_score": None,
            "tier": None,
            "confidence": 0.0,
            "available_dimensions": available_count,
            "min_required_dimensions": cfg.min_required_dimensions,
            "weights_config": {
                "market_demand": cfg.demand_weight,
                "competition": cfg.competition_weight,
                "product_availability": cfg.product_availability_weight,
                "customer_pain_points": cfg.customer_pain_weight,
            },
            "dimensions": dimensions_output,
            "explanation": (
                f"Insufficient evidence to calculate an opportunity score: only "
                f"{available_count} of {cfg.min_required_dimensions} required dimensions "
                f"have validated data (missing: {', '.join(missing)}). "
                "No arbitrary score was generated."
            ),
        }
        return scoring_summary, []

    real_available_weight = sum(weight for weight, _ in scored_dimensions.values())
    confidence = round(real_available_weight / total_configured_weight, 4)

    # When sufficiency is met via other modules but Google Maps returned 0 reviews,
    # retain customer_pain_points at its normal configured weight with a 20/100 floor baseline.
    weighted_dimensions = dict(scored_dimensions)
    if "customer_pain_points" not in weighted_dimensions and cfg.customer_pain_weight > 0:
        baseline_result = {
            "status": "scored",
            "score": CUSTOMER_PAIN_ZERO_REVIEWS_BASELINE,
            "baseline_applied": True,
            "rationale": (
                "No customer reviews returned by Google Maps; applied minimum "
                f"baseline score of {CUSTOMER_PAIN_ZERO_REVIEWS_BASELINE}/100 at normal weight."
            ),
        }
        weighted_dimensions["customer_pain_points"] = (
            cfg.customer_pain_weight,
            baseline_result,
        )
        dimensions_output["customer_pain_points"] = {
            "weight": cfg.customer_pain_weight,
            **baseline_result,
        }

    available_weight = sum(weight for weight, _ in weighted_dimensions.values())
    weighted_sum = sum(
        (weight / available_weight) * float(result["score"])
        for weight, result in weighted_dimensions.values()
    )
    overall_score = _clamp_score(weighted_sum)

    if overall_score >= cfg.high_opportunity_threshold:
        tier = "high"
    elif overall_score >= cfg.moderate_opportunity_threshold:
        tier = "moderate"
    else:
        tier = "low"

    for name, (weight, result) in weighted_dimensions.items():
        effective_weight = round(weight / available_weight, 4)
        dimensions_output[name]["effective_weight"] = effective_weight
        dimensions_output[name]["weighted_contribution"] = round(
            effective_weight * float(result["score"]), 2
        )

    baseline_note = (
        f" (including {CUSTOMER_PAIN_ZERO_REVIEWS_BASELINE}/100 baseline for missing customer reviews)"
        if "customer_pain_points" not in scored_dimensions
        and "customer_pain_points" in weighted_dimensions
        else ""
    )
    explanation = (
        f"Opportunity score {overall_score}/100 ({tier}) computed from "
        f"{available_count}/4 live dimensions{baseline_note} with confidence {confidence}."
    )

    scoring_summary = {
        "status": "scored",
        "overall_score": overall_score,
        "tier": tier,
        "confidence": confidence,
        "available_dimensions": available_count,
        "min_required_dimensions": cfg.min_required_dimensions,
        "weights_config": {
            "market_demand": cfg.demand_weight,
            "competition": cfg.competition_weight,
            "product_availability": cfg.product_availability_weight,
            "customer_pain_points": cfg.customer_pain_weight,
        },
        "dimensions": dimensions_output,
        "explanation": explanation,
    }

    opportunity_record = {
        "opportunity_id": uuid4().hex,
        "research_id": research_id,
        "user_id": user_id,
        "title": f"{scope.product_category} opportunity in {scope.target_city}",
        "product_category": scope.product_category,
        "target_city": scope.target_city,
        "target_audience": scope.target_audience,
        "overall_score": overall_score,
        "tier": tier,
        "confidence": confidence,
        "score_breakdown": dimensions_output,
        "explanation": explanation,
        "created_at": created_at,
    }

    return scoring_summary, [opportunity_record]
