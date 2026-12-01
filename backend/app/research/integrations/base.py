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
from app.research.normalizer import (
    city_matches_text,
    extract_valid_coordinates,
    haversine_km,
)
from app.research.schemas import IntegrationResult, ResearchScope

GOOGLE_MAPS_ENDPOINT = "https://api.scrapingdog.com/google_maps"
GOOGLE_GEOCODING_ENDPOINT = "https://maps.googleapis.com/maps/api/geocode/json"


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


def geocode_address_google(
    address: str,
    *,
    target_city: str,
    api_key: Optional[str] = None,
    city_center: Optional[tuple[float, float]] = None,
    timeout_seconds: int = 10,
) -> Optional[dict[str, Any]]:
    """Geocode a business address via Google Maps Geocoding API and verify city bounds."""
    resolved_key = (
        api_key if api_key is not None else settings.google_maps_api_key
    ).strip()
    cleaned_address = (address or "").strip()
    if not resolved_key or not cleaned_address:
        return None

    query_address = (
        cleaned_address
        if city_matches_text(target_city, cleaned_address)
        else f"{cleaned_address}, {target_city}"
    )
    qs = urllib_parse.urlencode({"address": query_address, "key": resolved_key})
    req = urllib_request.Request(
        f"{GOOGLE_GEOCODING_ENDPOINT}?{qs}",
        headers={"User-Agent": "RADAR-AI/1.0"},
        method="GET",
    )
    try:
        with urllib_request.urlopen(req, timeout=timeout_seconds) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception:  # noqa: BLE001 - safe fallback when geocoding fails
        return None

    if not isinstance(data, dict) or data.get("status") != "OK":
        return None
    results = data.get("results") or []
    if not results or not isinstance(results[0], dict):
        return None

    first = results[0]
    formatted = str(first.get("formatted_address") or "")
    components_text = " ".join(
        str(comp.get("long_name") or "")
        for comp in (first.get("address_components") or [])
        if isinstance(comp, dict)
    )
    if not (
        city_matches_text(target_city, formatted)
        or city_matches_text(target_city, components_text)
    ):
        return None

    location = (first.get("geometry") or {}).get("location") or {}
    lat, lon = extract_valid_coordinates(
        {"latitude": location.get("lat"), "longitude": location.get("lng")}
    )
    if lat is None or lon is None:
        return None

    if city_center is not None:
        if haversine_km(city_center[0], city_center[1], lat, lon) > 80.0:
            return None

    return {
        "latitude": lat,
        "longitude": lon,
        "place_id": first.get("place_id"),
        "formatted_address": formatted,
    }


OPEN_METEO_GEOCODING_ENDPOINT = "https://geocoding-api.open-meteo.com/v1/search"
PHOTON_GEOCODING_ENDPOINT = "https://photon.komoot.io/api/"


def geocode_city_free(
    target_city: str,
    timeout_seconds: int = 5,
) -> Optional[tuple[float, float]]:
    """Resolve city coordinates via free Open-Meteo / Photon geocoders when Google Geocoding is unavailable."""
    cleaned = (target_city or "").strip()
    if not cleaned:
        return None
    city_token = cleaned.split(",")[0].strip()

    # 1. Open-Meteo Geocoding API
    try:
        qs = urllib_parse.urlencode(
            {"name": city_token, "count": 5, "language": "en", "format": "json"}
        )
        req = urllib_request.Request(
            f"{OPEN_METEO_GEOCODING_ENDPOINT}?{qs}",
            headers={"User-Agent": "RADAR-AI/1.0"},
            method="GET",
        )
        with urllib_request.urlopen(req, timeout=timeout_seconds) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        for entry in (data.get("results") or []) if isinstance(data, dict) else []:
            if not isinstance(entry, dict):
                continue
            lat, lon = extract_valid_coordinates(
                {"latitude": entry.get("latitude"), "longitude": entry.get("longitude")}
            )
            if lat is None or lon is None:
                continue
            entry_text = " ".join(
                str(entry.get(k) or "")
                for k in ("name", "admin1", "country", "country_code")
            )
            if city_matches_text(cleaned, entry_text):
                return lat, lon
    except Exception:  # noqa: BLE001 - network fallback must never break pipeline
        pass

    # 2. Photon (Komoot) Geocoding API
    try:
        qs = urllib_parse.urlencode({"q": cleaned, "limit": 3, "lang": "en"})
        req = urllib_request.Request(
            f"{PHOTON_GEOCODING_ENDPOINT}?{qs}",
            headers={"User-Agent": "RADAR-AI/1.0"},
            method="GET",
        )
        with urllib_request.urlopen(req, timeout=timeout_seconds) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        for feat in (data.get("features") or []) if isinstance(data, dict) else []:
            if not isinstance(feat, dict):
                continue
            coords = (feat.get("geometry") or {}).get("coordinates")
            props = feat.get("properties") or {}
            if not isinstance(coords, list) or len(coords) < 2:
                continue
            lat, lon = extract_valid_coordinates(
                {"latitude": coords[1], "longitude": coords[0]}
            )
            if lat is None or lon is None:
                continue
            props_text = " ".join(
                str(props.get(k) or "")
                for k in ("name", "city", "state", "country")
            )
            if city_matches_text(cleaned, props_text):
                return lat, lon
    except Exception:  # noqa: BLE001 - network fallback must never break pipeline
        pass

    return None
