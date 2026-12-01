"""Scrapingdog Google Maps integration (Local Competition · P1)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from app.research.integrations.base import (
    build_failed_integration_result,
    build_placeholder_integration_result,
    fetch_scrapingdog_json,
    resolve_api_key,
)
from app.research.integrations.google_trends import resolve_city_geo
from app.research.normalizer import parse_count, parse_rating
from app.research.schemas import IntegrationResult, ResearchScope

ENDPOINT_URL: str = "https://api.scrapingdog.com/google_maps"


def fetch_google_maps_data(
    scope: ResearchScope,
    api_key: Optional[str] = None,
) -> IntegrationResult:
    """Fetch city-filtered, deduplicated local competitors and weighted ratings."""
    resolved_key = resolve_api_key(api_key)
    if not resolved_key:
        return build_placeholder_integration_result(
            module="local_competition",
            source="scrapingdog_google_maps",
            priority="P1",
            endpoint_url=ENDPOINT_URL,
            scope=scope,
            api_key="",
        )

    query = f"{scope.product_category} in {scope.target_city}".strip()
    try:
        resolved_geo = resolve_city_geo(scope.target_city, resolved_key)
        params: dict[str, Any] = {"query": query, "language": "en"}
        if resolved_geo:
            params["country"] = resolved_geo.lower()

        payload = fetch_scrapingdog_json(ENDPOINT_URL, params, api_key=resolved_key)
        if not isinstance(payload, dict):
            raise RuntimeError("Unexpected Google Maps payload shape.")

        search_results = [
            p for p in (payload.get("search_results") or []) if isinstance(p, dict)
        ]

        # Filter out clearly out-of-area results when city-matched addresses exist.
        city_token = scope.target_city.split(",")[0].strip().lower()
        city_matched = [
            p
            for p in search_results
            if city_token and city_token in str(p.get("address") or "").lower()
        ]
        filtered_results = city_matched if city_matched else search_results

        items: list[dict[str, Any]] = []
        seen: set[str] = set()
        weighted_sum = 0.0
        total_weight = 0
        unweighted_ratings: list[float] = []

        for place in filtered_results:
            dedup_key = str(
                place.get("data_id")
                or place.get("place_id")
                or f"{str(place.get('title') or '').strip().lower()}|{str(place.get('address') or '').strip().lower()}"
            )
            if dedup_key and dedup_key in seen:
                continue
            if dedup_key:
                seen.add(dedup_key)

            rating = parse_rating(place.get("rating"))
            reviews = parse_count(place.get("reviews"))
            if rating is not None:
                unweighted_ratings.append(rating)
                if reviews is not None and reviews > 0:
                    weighted_sum += rating * reviews
                    total_weight += reviews

            items.append(
                {
                    "title": place.get("title"),
                    "data_id": place.get("data_id"),
                    "place_id": place.get("place_id"),
                    "rating": rating,
                    "reviews": reviews,
                    "type": place.get("type"),
                    "address": place.get("address"),
                    "open_state": place.get("open_state"),
                    "phone": place.get("phone"),
                    "website": place.get("website"),
                    "gps_coordinates": place.get("gps_coordinates"),
                }
            )

        if total_weight > 0:
            avg_rating: Optional[float] = round(weighted_sum / total_weight, 2)
        elif unweighted_ratings:
            avg_rating = round(sum(unweighted_ratings) / len(unweighted_ratings), 2)
        else:
            avg_rating = None

        return IntegrationResult(
            module="local_competition",
            source="scrapingdog_google_maps",
            priority="P1",
            status="success",
            is_placeholder=False,
            endpoint_configured=True,
            api_key_configured=True,
            raw_data={
                "query": query,
                "country": resolved_geo.lower() if resolved_geo else None,
                "data_status": "available" if items else "empty",
                "is_mock": False,
                "items": items,
                "average_rating": avg_rating,
            },
            message=f"Fetched {len(items)} deduplicated Google Maps local competitor places.",
            error=None,
            fetched_at=datetime.now(timezone.utc).isoformat(),
        )
    except Exception as exc:  # noqa: BLE001
        return build_failed_integration_result(
            module="local_competition",
            source="scrapingdog_google_maps",
            priority="P1",
            endpoint_url=ENDPOINT_URL,
            error=str(exc),
        )
