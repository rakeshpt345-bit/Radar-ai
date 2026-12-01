"""Market metrics calculation from normalized research module data."""

from __future__ import annotations

import os
from typing import Any, Optional

from app.core.config import settings
from app.research.schemas import ModuleResult, ModuleStatus


def _extract_numeric(payload: Optional[dict[str, Any]], key: str) -> Optional[float]:
    """Safely extract a numeric metric only if explicitly present in normalized payload."""
    if not payload or not isinstance(payload, dict):
        return None
    inner = payload.get("payload")
    if not isinstance(inner, dict):
        return None
    val = inner.get(key)
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        return float(val)
    return None


def _average_optional(values: list[Optional[float]]) -> Optional[float]:
    valid = [v for v in values if v is not None]
    return round(sum(valid) / len(valid), 4) if valid else None


def _has_valid_data(mod: Optional[ModuleResult]) -> bool:
    """Return True only when a module completed successfully with validated data."""
    return bool(
        mod is not None
        and mod.status == ModuleStatus.COMPLETED
        and mod.data_available
    )


def resolve_min_required_dimensions(
    override: Optional[int] = None,
) -> int:
    """Resolve SCORING_MIN_REQUIRED_DIMENSIONS dynamically from env or settings."""
    if override is not None:
        return max(1, int(override))
    env_val = os.getenv("SCORING_MIN_REQUIRED_DIMENSIONS")
    if env_val is not None and env_val.strip():
        try:
            return max(1, int(env_val.strip()))
        except ValueError:
            pass
    return max(1, int(settings.scoring_min_required_dimensions))


def calculate_market_metrics(
    results: dict[str, ModuleResult],
    *,
    min_required_dimensions: Optional[int] = None,
) -> dict[str, Any]:
    """Compute coverage, data quality, and available market metrics without fabrication."""
    required_dimensions = resolve_min_required_dimensions(min_required_dimensions)

    total_modules = len(results)
    completed_modules = [
        r.module for r in results.values() if r.status == ModuleStatus.COMPLETED
    ]
    completed_with_data = [r for r in results.values() if _has_valid_data(r)]
    empty_modules = [
        r.module
        for r in results.values()
        if r.status == ModuleStatus.COMPLETED and not r.data_available
    ]
    not_configured = [
        r.module for r in results.values() if r.status == ModuleStatus.NOT_CONFIGURED
    ]
    failed = [r.module for r in results.values() if r.status == ModuleStatus.FAILED]

    coverage_ratio = (
        round(len(completed_with_data) / total_modules, 4) if total_modules > 0 else 0.0
    )

    priority_coverage: dict[str, dict[str, int]] = {
        "P0": {"total": 0, "with_data": 0},
        "P1": {"total": 0, "with_data": 0},
        "P2": {"total": 0, "with_data": 0},
    }
    for res in results.values():
        bucket = priority_coverage[res.priority]
        bucket["total"] += 1
        if _has_valid_data(res):
            bucket["with_data"] += 1

    demand_mod = results.get("demand_analysis")
    competitor_mod = results.get("competitor_discovery")
    product_mod = results.get("product_intelligence")
    local_mod = results.get("local_competition")
    pain_mod = results.get("customer_pain_analysis")
    cross_mod = results.get("cross_platform_intelligence")

    demand_available = _has_valid_data(demand_mod)
    competition_available = _has_valid_data(competitor_mod) or _has_valid_data(local_mod)
    product_available = _has_valid_data(product_mod) or _has_valid_data(cross_mod)
    pain_available = _has_valid_data(pain_mod)

    available_dimensions = [
        name
        for name, flag in (
            ("market_demand", demand_available),
            ("competition", competition_available),
            ("product_availability", product_available),
            ("customer_pain_points", pain_available),
        )
        if flag
    ]
    available_dimensions_count = len(available_dimensions)
    scoring_sufficient = available_dimensions_count >= required_dimensions

    oos_ratio = _average_optional(
        [
            _extract_numeric(
                product_mod.normalized_data if _has_valid_data(product_mod) else None,
                "out_of_stock_ratio",
            ),
            _extract_numeric(
                cross_mod.normalized_data if _has_valid_data(cross_mod) else None,
                "out_of_stock_ratio",
            ),
        ]
    )
    avg_price = _average_optional(
        [
            _extract_numeric(
                product_mod.normalized_data if _has_valid_data(product_mod) else None,
                "average_price",
            ),
            _extract_numeric(
                cross_mod.normalized_data if _has_valid_data(cross_mod) else None,
                "average_price",
            ),
        ]
    )
    brand_counts = [
        v
        for v in (
            _extract_numeric(
                product_mod.normalized_data if _has_valid_data(product_mod) else None,
                "unique_brand_count",
            ),
            _extract_numeric(
                cross_mod.normalized_data if _has_valid_data(cross_mod) else None,
                "unique_brand_count",
            ),
        )
        if v is not None
    ]

    demand_payload = demand_mod.normalized_data if demand_available and demand_mod else None
    demand_inner = (
        demand_payload.get("payload") if isinstance(demand_payload, dict) else None
    )
    is_estimated_proxy = (
        bool(demand_inner.get("is_estimated_proxy"))
        if isinstance(demand_inner, dict)
        else False
    )
    demand_data_status = (
        str(demand_inner.get("data_status"))
        if isinstance(demand_inner, dict) and demand_inner.get("data_status")
        else ("estimated_proxy" if is_estimated_proxy else ("available" if demand_available else "unavailable"))
    )

    raw_local_rating = _extract_numeric(
        local_mod.normalized_data if _has_valid_data(local_mod) and local_mod else None,
        "average_rating",
    )
    bounded_local_rating = (
        round(raw_local_rating, 2)
        if raw_local_rating is not None and 1.0 <= raw_local_rating <= 5.0
        else None
    )

    pain_payload = pain_mod.normalized_data if pain_available and pain_mod else None
    negative_reviews_val = _extract_numeric(pain_payload, "negative_reviews")
    neutral_reviews_val = _extract_numeric(pain_payload, "neutral_reviews")
    positive_reviews_val = _extract_numeric(pain_payload, "positive_reviews")
    pain_point_count_val = _extract_numeric(pain_payload, "pain_point_count")

    return {
        "data_sufficiency": {
            "total_modules": total_modules,
            "completed_modules": len(completed_modules),
            "modules_with_data": len(completed_with_data),
            "coverage_ratio": coverage_ratio,
            "empty_modules": empty_modules,
            "not_configured_modules": not_configured,
            "failed_modules": failed,
            "priority_coverage": priority_coverage,
            "available_dimensions": available_dimensions,
            "available_dimensions_count": available_dimensions_count,
            "min_required_dimensions": required_dimensions,
            "scoring_sufficient": scoring_sufficient,
            "sufficient_for_full_analysis": scoring_sufficient,
        },
        "demand_metrics": {
            "available": demand_available,
            "data_status": demand_data_status,
            "is_estimated_proxy": is_estimated_proxy,
            "interest_index": _extract_numeric(demand_payload, "interest_index"),
            "record_count": demand_mod.record_count if demand_available and demand_mod else 0,
        },
        "competition_metrics": {
            "available": competition_available,
            "online_competitor_count": (
                competitor_mod.record_count
                if _has_valid_data(competitor_mod) and competitor_mod
                else None
            ),
            "local_competitor_count": (
                local_mod.record_count
                if _has_valid_data(local_mod) and local_mod
                else None
            ),
            "average_local_rating": bounded_local_rating,
        },
        "product_metrics": {
            "available": product_available,
            "primary_platform_product_count": (
                product_mod.record_count
                if _has_valid_data(product_mod) and product_mod
                else None
            ),
            "cross_platform_product_count": (
                cross_mod.record_count
                if _has_valid_data(cross_mod) and cross_mod
                else None
            ),
            "out_of_stock_ratio": oos_ratio,
            "average_price": avg_price,
            "unique_brand_count": int(max(brand_counts)) if brand_counts else None,
        },
        "customer_pain_metrics": {
            "available": pain_available,
            "review_count": (
                pain_mod.record_count if pain_available and pain_mod else None
            ),
            "negative_reviews": (
                int(negative_reviews_val) if negative_reviews_val is not None else None
            ),
            "neutral_reviews": (
                int(neutral_reviews_val) if neutral_reviews_val is not None else None
            ),
            "positive_reviews": (
                int(positive_reviews_val) if positive_reviews_val is not None else None
            ),
            "pain_point_count": (
                int(pain_point_count_val) if pain_point_count_val is not None else None
            ),
            "negative_sentiment_ratio": _extract_numeric(
                pain_payload,
                "negative_sentiment_ratio",
            ),
        },
    }
