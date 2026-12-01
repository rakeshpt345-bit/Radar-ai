"""Scrapingdog Google Maps Reviews integration (Customer Pain Analysis · P1)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from app.research.integrations.base import (
    GOOGLE_MAPS_ENDPOINT,
    build_failed_integration_result,
    build_placeholder_integration_result,
    fetch_scrapingdog_json,
    resolve_api_key,
)
from app.research.normalizer import (
    SENTIMENT_CATEGORY_LABELS,
    classify_review_rating,
    summarize_review_sentiment,
)
from app.research.schemas import IntegrationResult, ResearchScope

ENDPOINT_URL: str = "https://api.scrapingdog.com/google_maps/reviews"


def fetch_google_maps_reviews_data(
    scope: ResearchScope,
    api_key: Optional[str] = None,
) -> IntegrationResult:
    """Fetch balanced and low-rated customer reviews for local places."""
    resolved_key = resolve_api_key(api_key)
    if not resolved_key:
        return build_placeholder_integration_result(
            module="customer_pain_analysis",
            source="scrapingdog_google_maps_reviews",
            priority="P1",
            endpoint_url=ENDPOINT_URL,
            scope=scope,
            api_key="",
        )

    try:
        maps_payload = fetch_scrapingdog_json(
            GOOGLE_MAPS_ENDPOINT,
            {"query": f"{scope.product_category} in {scope.target_city}", "language": "en"},
            api_key=resolved_key,
        )
        places = (
            maps_payload.get("search_results") or []
            if isinstance(maps_payload, dict)
            else []
        )

        # Pick up to 2 places that have a data_id and reviews.
        target_places = [
            p
            for p in places
            if isinstance(p, dict) and p.get("data_id") and (p.get("reviews") or 0) > 0
        ]
        target_places.sort(key=lambda p: p.get("reviews") or 0, reverse=True)
        target_places = target_places[:2]

        items: list[dict[str, Any]] = []
        seen_keys: set[str] = set()

        # Sample relevant reviews for top places + lowest-rated reviews on the primary place
        # so real customer complaints are represented alongside top reviews.
        fetch_specs: list[tuple[dict[str, Any], str]] = []
        for idx, place in enumerate(target_places):
            fetch_specs.append((place, "qualityScore"))
            if idx == 0:
                fetch_specs.append((place, "ratingLow"))

        for place, sort_by in fetch_specs:
            rev_payload = fetch_scrapingdog_json(
                ENDPOINT_URL,
                {
                    "data_id": place["data_id"],
                    "language": "en",
                    "sort_by": sort_by,
                },
                api_key=resolved_key,
            )
            if not isinstance(rev_payload, dict):
                continue
            for rev in rev_payload.get("reviews_results") or []:
                if not isinstance(rev, dict):
                    continue
                user_name = (
                    (rev.get("user") or {}).get("name")
                    if isinstance(rev.get("user"), dict)
                    else None
                )
                dedup_key = str(
                    rev.get("review_id")
                    or f"{place.get('data_id')}:{user_name}:{rev.get('date')}:{rev.get('snippet')}"
                )
                if dedup_key in seen_keys:
                    continue
                seen_keys.add(dedup_key)

                rating = rev.get("rating")
                sentiment = classify_review_rating(rating)
                category = (
                    SENTIMENT_CATEGORY_LABELS[sentiment]
                    if sentiment is not None
                    else "Uncategorized"
                )

                snippet = rev.get("snippet") or ""
                if not snippet and isinstance(rev.get("details"), dict):
                    snippet = "; ".join(
                        f"{k}: {v}" for k, v in rev["details"].items() if v
                    )

                items.append(
                    {
                        "place_title": place.get("title"),
                        "rating": rating,
                        "sentiment": sentiment,
                        "category": category,
                        "date": rev.get("date"),
                        "snippet": snippet,
                        "user": user_name,
                    }
                )

        summary = summarize_review_sentiment(items)

        return IntegrationResult(
            module="customer_pain_analysis",
            source="scrapingdog_google_maps_reviews",
            priority="P1",
            status="success",
            is_placeholder=False,
            endpoint_configured=True,
            api_key_configured=True,
            raw_data={
                "items": items,
                "places_sampled": [p.get("title") for p in target_places],
                "negative_reviews": summary["negative_reviews"],
                "neutral_reviews": summary["neutral_reviews"],
                "positive_reviews": summary["positive_reviews"],
                "pain_point_count": summary["pain_point_count"],
                "negative_sentiment_ratio": summary["negative_sentiment_ratio"],
                "sentiment_breakdown": summary["sentiment_breakdown"],
            },
            message=(
                f"Fetched {len(items)} deduplicated Google Maps customer reviews "
                "(including critical ratingLow sample)."
            ),
            error=None,
            fetched_at=datetime.now(timezone.utc).isoformat(),
        )
    except Exception as exc:  # noqa: BLE001
        return build_failed_integration_result(
            module="customer_pain_analysis",
            source="scrapingdog_google_maps_reviews",
            priority="P1",
            endpoint_url=ENDPOINT_URL,
            error=str(exc),
        )
