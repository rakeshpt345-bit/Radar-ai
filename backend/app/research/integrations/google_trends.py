"""Scrapingdog Google Trends integration with city geo filtering and Search demand fallback."""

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
from app.research.schemas import IntegrationResult, ResearchScope

ENDPOINT_URL: str = "https://api.scrapingdog.com/google_trends"
GOOGLE_SEARCH_ENDPOINT: str = "https://api.scrapingdog.com/google"

COMMON_CITY_GEO: dict[str, str] = {
    "jaipur": "IN",
    "delhi": "IN",
    "new delhi": "IN",
    "mumbai": "IN",
    "bengaluru": "IN",
    "bangalore": "IN",
    "hyderabad": "IN",
    "pune": "IN",
    "chennai": "IN",
    "kolkata": "IN",
    "ahmedabad": "IN",
    "surat": "IN",
    "austin": "US",
    "new york": "US",
    "san francisco": "US",
    "los angeles": "US",
    "chicago": "US",
    "seattle": "US",
    "boston": "US",
    "london": "GB",
    "manchester": "GB",
    "toronto": "CA",
    "vancouver": "CA",
    "sydney": "AU",
    "melbourne": "AU",
    "singapore": "SG",
    "dubai": "AE",
    "berlin": "DE",
    "paris": "FR",
}

COUNTRY_NAME_TO_ISO: dict[str, str] = {
    "india": "IN",
    "united states": "US",
    "usa": "US",
    "u.s.": "US",
    "united kingdom": "GB",
    "uk": "GB",
    "canada": "CA",
    "australia": "AU",
    "singapore": "SG",
    "united arab emirates": "AE",
    "uae": "AE",
    "germany": "DE",
    "france": "FR",
    "japan": "JP",
    "brazil": "BR",
    "mexico": "MX",
    "indonesia": "ID",
    "netherlands": "NL",
    "spain": "ES",
    "italy": "IT",
}


def resolve_city_geo(target_city: str, api_key: str) -> Optional[str]:
    """Resolve a target city string to a Scrapingdog-supported ISO country geo code."""
    cleaned = (target_city or "").strip()
    if not cleaned:
        return None

    parts = [p.strip().lower() for p in cleaned.split(",") if p.strip()]
    primary_city = parts[0] if parts else cleaned.lower()

    if primary_city in COMMON_CITY_GEO:
        return COMMON_CITY_GEO[primary_city]

    for part in reversed(parts):
        if part in COUNTRY_NAME_TO_ISO:
            return COUNTRY_NAME_TO_ISO[part]
        if len(part) == 2 and part.isalpha():
            return part.upper()

    # Fall back to Google Maps lookup to infer the country for lesser-known cities.
    try:
        maps_payload = fetch_scrapingdog_json(
            GOOGLE_MAPS_ENDPOINT,
            {"query": cleaned, "language": "en"},
            api_key=api_key,
        )
    except Exception:  # noqa: BLE001
        return None

    if not isinstance(maps_payload, dict):
        return None

    for place in maps_payload.get("search_results") or []:
        if not isinstance(place, dict):
            continue
        address = str(place.get("address") or "").strip()
        if not address:
            continue
        addr_parts = [p.strip().lower() for p in address.split(",") if p.strip()]
        for token in reversed(addr_parts):
            if token in COUNTRY_NAME_TO_ISO:
                return COUNTRY_NAME_TO_ISO[token]
    return None


def _extract_numeric_value(entry: dict[str, Any]) -> Optional[float]:
    """Extract numeric trend value from Scrapingdog regional or timeline entries."""
    raw_val = entry.get("extracted_value")
    if isinstance(raw_val, (int, float)) and not isinstance(raw_val, bool):
        return float(raw_val)
    raw_str = entry.get("value")
    if isinstance(raw_str, (int, float)) and not isinstance(raw_str, bool):
        return float(raw_str)
    if isinstance(raw_str, str):
        stripped = raw_str.strip().rstrip("%")
        try:
            return float(stripped)
        except ValueError:
            return None
    return None


def _match_city_in_region_breakdown(
    region_entries: list[Any], target_city: str
) -> Optional[dict[str, Any]]:
    """Find an exact or substring-safe match for target_city in GEO_MAP_0 results."""
    city_norm = target_city.split(",")[0].strip().lower()
    if not city_norm:
        return None

    for entry in region_entries:
        if not isinstance(entry, dict):
            continue
        location = str(entry.get("location") or "").strip()
        loc_norm = location.split(",")[0].strip().lower()
        if loc_norm == city_norm or city_norm in loc_norm.split():
            val = _extract_numeric_value(entry)
            if val is not None:
                return {"location": location, "value": val, "geo": entry.get("geo")}
    return None


def _fetch_google_search_demand_proxy(
    scope: ResearchScope,
    api_key: str,
    resolved_geo: str,
    trends_error: str,
) -> IntegrationResult:
    """Derive clearly labeled estimated demand proxy signals when Google Trends fails."""
    query = f"{scope.product_category} {scope.target_city}".strip()
    payload = fetch_scrapingdog_json(
        GOOGLE_SEARCH_ENDPOINT,
        {
            "query": query,
            "page": "0",
            "country": resolved_geo.lower(),
            "language": "en",
        },
        api_key=api_key,
    )
    if not isinstance(payload, dict):
        raise RuntimeError("Unexpected Google Search demand proxy payload shape.")

    organic = payload.get("organic_results") or []
    local = payload.get("local_results") or []
    paa = payload.get("peopleAlsoAskedFor") or []

    # Grounded estimated demand proxy (0-100) derived from observed SERP density.
    organic_pts = min(len(organic), 10) * 4.0
    local_pts = min(len(local), 3) * (25.0 / 3.0)
    paa_pts = min(len(paa), 4) * 6.25
    interest_index = round(min(100.0, organic_pts + local_pts + paa_pts), 2)

    items: list[dict[str, Any]] = []
    for entry in paa[:6]:
        if isinstance(entry, dict) and entry.get("question"):
            items.append(
                {
                    "term": entry["question"],
                    "source_type": "people_also_asked",
                }
            )
    for entry in organic[:5]:
        if isinstance(entry, dict) and entry.get("title"):
            items.append(
                {
                    "term": entry["title"],
                    "source_type": "organic_demand_signal",
                }
            )

    return IntegrationResult(
        module="demand_analysis",
        source="scrapingdog_google_search_demand_proxy",
        priority="P0",
        status="success",
        is_placeholder=False,
        endpoint_configured=True,
        api_key_configured=True,
        raw_data={
            "query": query,
            "target_city": scope.target_city,
            "geo": resolved_geo,
            "geo_level": "city_search_proxy",
            "demand_mode": "google_search_proxy",
            "data_origin": "estimated_search_proxy",
            "data_status": "estimated_proxy",
            "is_estimated_proxy": True,
            "is_mock": False,
            "trends_upstream_error": trends_error,
            "interest_index": interest_index,
            "organic_count": len(organic),
            "local_pack_count": len(local),
            "people_also_asked_count": len(paa),
            "items": items,
        },
        message=(
            f"[Estimated Demand Proxy — Google Trends unavailable ({trends_error})] "
            f"Derived estimated search-interest proxy {interest_index}/100 for "
            f"'{scope.target_city}' ({resolved_geo}) from Google Search "
            f"({len(organic)} organic, {len(local)} local pack, {len(paa)} buyer questions)."
        ),
        error=None,
        fetched_at=datetime.now(timezone.utc).isoformat(),
    )


def fetch_google_trends_data(
    scope: ResearchScope,
    api_key: Optional[str] = None,
) -> IntegrationResult:
    """Fetch geo-filtered search interest from Scrapingdog Google Trends."""
    resolved_key = resolve_api_key(api_key)
    if not resolved_key:
        return build_placeholder_integration_result(
            module="demand_analysis",
            source="scrapingdog_google_trends",
            priority="P0",
            endpoint_url=ENDPOINT_URL,
            scope=scope,
            api_key="",
        )

    target_city = (scope.target_city or "").strip()
    if not target_city:
        return build_failed_integration_result(
            module="demand_analysis",
            source="scrapingdog_google_trends",
            priority="P0",
            endpoint_url=ENDPOINT_URL,
            error="Missing target_city: cannot apply geographical filtering.",
        )

    resolved_geo = resolve_city_geo(target_city, resolved_key)
    if not resolved_geo:
        return build_failed_integration_result(
            module="demand_analysis",
            source="scrapingdog_google_trends",
            priority="P0",
            endpoint_url=ENDPOINT_URL,
            error=(
                f"Unsupported or unresolvable target_city '{target_city}': "
                "could not map to a supported Google Trends geo code."
            ),
        )

    trends_error: Optional[str] = None
    try:
        payload = fetch_scrapingdog_json(
            ENDPOINT_URL,
            {
                "query": scope.product_category,
                "data_type": "TIMESERIES",
                "geo": resolved_geo,
                "cat": "0",
                "date": "today 12-m",
            },
            api_key=resolved_key,
        )
        if not isinstance(payload, dict):
            raise RuntimeError("Unexpected Google Trends payload shape.")

        timeline = (
            (payload.get("interest_over_time") or {}).get("timeline_data")
            or payload.get("timeline_data")
            or payload.get("timeseries")
            or []
        )
        items: list[dict[str, Any]] = []
        numeric_values: list[float] = []

        for point in timeline:
            if not isinstance(point, dict):
                continue
            label = str(point.get("date") or point.get("label") or "").strip()
            val: Optional[float] = None
            values_list = point.get("values")
            if isinstance(values_list, list) and values_list:
                first_val = values_list[0]
                if isinstance(first_val, dict):
                    val = _extract_numeric_value(first_val)
            else:
                val = _extract_numeric_value(point)

            if label and val is not None:
                numeric_values.append(val)
                items.append({"date": label, "value": val})

        timeseries_index = (
            round(sum(numeric_values) / len(numeric_values), 2)
            if numeric_values
            else None
        )

        # Request city-level breakdown via GEO_MAP_0 with region=CITY.
        city_match: Optional[dict[str, Any]] = None
        try:
            city_payload = fetch_scrapingdog_json(
                ENDPOINT_URL,
                {
                    "query": scope.product_category,
                    "data_type": "GEO_MAP_0",
                    "geo": resolved_geo,
                    "region": "CITY",
                },
                api_key=resolved_key,
            )
            if isinstance(city_payload, dict):
                region_entries = city_payload.get("interest_by_region") or []
                if isinstance(region_entries, list):
                    city_match = _match_city_in_region_breakdown(
                        region_entries, target_city
                    )
        except Exception:  # noqa: BLE001 - preserve TIMESERIES if GEO_MAP_0 fails
            city_match = None

        if city_match is not None:
            interest_index = round(float(city_match["value"]), 2)
            geo_level = "city"
            geo_msg = (
                f"Matched city-level Google Trends interest {interest_index}/100 "
                f"for '{city_match['location']}' (geo={resolved_geo})."
            )
        else:
            interest_index = timeseries_index
            geo_level = "country"
            geo_msg = (
                f"Fetched {len(items)} Google Trends data points for geo={resolved_geo} "
                f"(city-level breakdown unavailable for '{target_city}')."
            )

        return IntegrationResult(
            module="demand_analysis",
            source="scrapingdog_google_trends",
            priority="P0",
            status="success",
            is_placeholder=False,
            endpoint_configured=True,
            api_key_configured=True,
            raw_data={
                "query": scope.product_category,
                "target_city": target_city,
                "geo": resolved_geo,
                "geo_level": geo_level,
                "city_interest_index": city_match["value"] if city_match else None,
                "timeseries_interest_index": timeseries_index,
                "demand_mode": "google_trends",
                "data_origin": "google_trends",
                "data_status": "available" if (items or interest_index is not None) else "empty",
                "is_estimated_proxy": False,
                "is_mock": False,
                "interest_index": interest_index,
                "items": items,
            },
            message=geo_msg,
            error=None,
            fetched_at=datetime.now(timezone.utc).isoformat(),
        )
    except Exception as exc:  # noqa: BLE001
        trends_error = str(exc)

    try:
        return _fetch_google_search_demand_proxy(
            scope=scope,
            api_key=resolved_key,
            resolved_geo=resolved_geo,
            trends_error=trends_error,
        )
    except Exception as proxy_exc:  # noqa: BLE001
        return build_failed_integration_result(
            module="demand_analysis",
            source="scrapingdog_google_trends",
            priority="P0",
            endpoint_url=ENDPOINT_URL,
            error=f"Trends failed ({trends_error}); Search proxy failed ({proxy_exc})",
        )
