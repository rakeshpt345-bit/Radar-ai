"""Shared HTTP helper and location utilities for Scrapingdog integrations."""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from typing import Any, Literal, Optional
from urllib import error as urllib_error
from urllib import parse as urllib_parse
from urllib import request as urllib_request

from app.core.config import settings
from app.research.schemas import IntegrationResult, ResearchScope

GOOGLE_MAPS_ENDPOINT = "https://api.scrapingdog.com/google_maps"


def resolve_api_key(api_key: Optional[str]) -> str:
    """Resolve explicit or environment-configured Scrapingdog API key."""
    return (api_key if api_key is not None else settings.scrapingdog_api_key).strip()


def build_placeholder_integration_result(
    *,
    module: str,
    source: str,
    priority: Literal["P0", "P1", "P2"],
    endpoint_url: Optional[str],
    scope: ResearchScope,
    api_key: Optional[str] = None,
) -> IntegrationResult:
    """Return an honest unconfigured response when API key or endpoint is missing."""
    resolved_key = resolve_api_key(api_key)
    key_configured = bool(resolved_key)
    endpoint_configured = bool(endpoint_url)

    missing_parts: list[str] = []
    if not endpoint_configured:
        missing_parts.append("endpoint specification")
    if not key_configured:
        missing_parts.append("SCRAPINGDOG_API_KEY")

    missing_summary = " and ".join(missing_parts) if missing_parts else "client handler"
    return IntegrationResult(
        module=module,
        source=source,
        priority=priority,
        status="not_configured",
        is_placeholder=True,
        endpoint_configured=endpoint_configured,
        api_key_configured=key_configured,
        raw_data=None,
        message=(
            f"Placeholder for {source} ({module}) for '{scope.product_category}' "
            f"in '{scope.target_city}': awaiting {missing_summary}."
        ),
        error=None,
        fetched_at=datetime.now(timezone.utc).isoformat(),
    )


def build_failed_integration_result(
    *,
    module: str,
    source: str,
    priority: Literal["P0", "P1", "P2"],
    endpoint_url: str,
    error: str,
) -> IntegrationResult:
    """Return a structured failure envelope without inventing fallback data."""
    return IntegrationResult(
        module=module,
        source=source,
        priority=priority,
        status="failed",
        is_placeholder=False,
        endpoint_configured=True,
        api_key_configured=True,
        raw_data=None,
        message=f"{source} request failed.",
        error=error,
        fetched_at=datetime.now(timezone.utc).isoformat(),
    )


def fetch_scrapingdog_json(
    endpoint_url: str,
    params: dict[str, Any],
    api_key: str,
    timeout_seconds: int = 35,
) -> dict[str, Any] | list[Any]:
    """Execute a GET request to Scrapingdog and parse the JSON response."""
    clean_params = {
        k: v for k, v in params.items() if v is not None and str(v) != ""
    }
    clean_params["api_key"] = api_key
    query_string = urllib_parse.urlencode(clean_params)
    full_url = f"{endpoint_url}?{query_string}"

    last_error: Optional[Exception] = None
    for attempt in range(2):
        req = urllib_request.Request(
            full_url,
            headers={"User-Agent": "RADAR-AI/1.0"},
            method="GET",
        )
        try:
            with urllib_request.urlopen(req, timeout=timeout_seconds) as resp:
                raw_text = resp.read().decode("utf-8")
            parsed = json.loads(raw_text)
            if not isinstance(parsed, (dict, list)):
                raise RuntimeError("Scrapingdog returned non-JSON object/list response.")
            return parsed
        except urllib_error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:300]
            last_error = RuntimeError(f"HTTP {exc.code}: {detail}")
            if exc.code in (429, 503) and attempt == 0:
                time.sleep(1.0)
                continue
            raise last_error from exc
        except (urllib_error.URLError, TimeoutError) as exc:
            last_error = RuntimeError(f"Network/timeout error: {exc}")
            if attempt == 0:
                time.sleep(1.0)
                continue
            raise last_error from exc

    raise RuntimeError(str(last_error or "Scrapingdog request failed."))


def lookup_city_coordinates(
    city: str,
    api_key: str,
) -> Optional[tuple[float, float]]:
    """Resolve latitude/longitude for a target city via Google Maps Search."""
    payload = fetch_scrapingdog_json(
        GOOGLE_MAPS_ENDPOINT,
        {"query": city, "language": "en"},
        api_key=api_key,
    )
    if not isinstance(payload, dict):
        return None
    for place in payload.get("search_results") or []:
        if not isinstance(place, dict):
            continue
        gps = place.get("gps_coordinates")
        if isinstance(gps, dict):
            lat = gps.get("latitude")
            lon = gps.get("longitude")
            if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
                return float(lat), float(lon)
    return None
