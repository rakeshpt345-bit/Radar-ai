"""Scrapingdog Google Search integration (Competitor Discovery · P0)."""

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

ENDPOINT_URL: str = "https://api.scrapingdog.com/google"


def fetch_google_search_data(
    scope: ResearchScope,
    api_key: Optional[str] = None,
) -> IntegrationResult:
    """Fetch online competitor search findings from Scrapingdog Google Search API."""
    resolved_key = resolve_api_key(api_key)
    if not resolved_key:
        return build_placeholder_integration_result(
            module="competitor_discovery",
            source="scrapingdog_google_search",
            priority="P0",
            endpoint_url=ENDPOINT_URL,
            scope=scope,
            api_key="",
        )

    query = f"{scope.product_category} {scope.target_city}".strip()
    try:
        resolved_geo = resolve_city_geo(scope.target_city, resolved_key)
        params: dict[str, Any] = {"query": query, "page": "0", "language": "en"}
        if resolved_geo:
            params["country"] = resolved_geo.lower()

        payload = fetch_scrapingdog_json(ENDPOINT_URL, params, api_key=resolved_key)
        if not isinstance(payload, dict):
            raise RuntimeError("Unexpected Google Search payload shape.")

        organic = payload.get("organic_results") or []
        local = payload.get("local_results") or []
        items: list[dict[str, Any]] = []
        seen: set[str] = set()

        for entry in organic:
            if not isinstance(entry, dict):
                continue
            dedup_key = str(entry.get("link") or entry.get("title") or "").strip().lower()
            if dedup_key and dedup_key in seen:
                continue
            if dedup_key:
                seen.add(dedup_key)
            items.append(
                {
                    "title": entry.get("title"),
                    "link": entry.get("link"),
                    "displayed_link": entry.get("displayed_link"),
                    "snippet": entry.get("snippet"),
                    "rank": entry.get("rank"),
                    "source_type": "organic",
                }
            )
        for entry in local:
            if not isinstance(entry, dict):
                continue
            dedup_key = (
                f"{str(entry.get('title') or '').strip().lower()}|"
                f"{str(entry.get('address') or '').strip().lower()}"
            )
            if dedup_key and dedup_key in seen:
                continue
            if dedup_key:
                seen.add(dedup_key)
            items.append(
                {
                    "title": entry.get("title"),
                    "rating": parse_rating(entry.get("rating")),
                    "reviews": parse_count(entry.get("reviews")),
                    "type": entry.get("type"),
                    "address": entry.get("address"),
                    "source_type": "local_pack",
                }
            )

        return IntegrationResult(
            module="competitor_discovery",
            source="scrapingdog_google_search",
            priority="P0",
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
                "organic_count": len(organic),
                "local_pack_count": len(local),
            },
            message=f"Fetched {len(items)} deduplicated Google Search competitor results.",
            error=None,
            fetched_at=datetime.now(timezone.utc).isoformat(),
        )
    except Exception as exc:  # noqa: BLE001
        return build_failed_integration_result(
            module="competitor_discovery",
            source="scrapingdog_google_search",
            priority="P0",
            endpoint_url=ENDPOINT_URL,
            error=str(exc),
        )
