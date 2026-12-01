"""Scrapingdog Google Maps integration (Local Competition · P1)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from app.core.config import settings
from app.research.integrations.base import (
    build_failed_integration_result,
    build_placeholder_integration_result,
    fetch_scrapingdog_json,
    geocode_address_google,
    geocode_city_free,
    resolve_api_key,
)
from app.research.integrations.google_trends import resolve_city_geo
from app.research.normalizer import (
    city_matches_text,
    extract_valid_coordinates,
    haversine_km,
    parse_count,
    parse_rating,
)
from app.research.schemas import IntegrationResult, ResearchScope

ENDPOINT_URL: str = "https://api.scrapingdog.com/google_maps"
MAX_GEOCODE_LOOKUPS = 5
MAX_CITY_RADIUS_KM = 80.0


def fetch_google_maps_data(
    scope: ResearchScope,
    api_key: Optional[str] = None,
    geocoding_api_key: Optional[str] = None,
) -> IntegrationResult:
    """Fetch city-filtered, deduplicated local competitors with validated coordinates."""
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

        # Enforce target_city address match whenever an address is provided.
        filtered_results: list[dict[str, Any]] = []
        for place in search_results:
            addr = str(place.get("address") or "").strip()
            if addr and not city_matches_text(scope.target_city, addr):
                continue
            filtered_results.append(place)

        # Derive city_center from first valid city-matched coordinate, a city-boundary entity,
        # Google Geocoding API, or free Open-Meteo/Photon geocoding.
        city_center: Optional[tuple[float, float]] = None
        for place in filtered_results:
            lat, lon = extract_valid_coordinates(place)
            if lat is not None and lon is not None:
                city_center = (lat, lon)
                break

        city_token = scope.target_city.split(",")[0].strip().lower()
        if city_center is None:
            for place in search_results:
                title_norm = str(place.get("title") or "").strip().lower()
                if title_norm and city_token and (
                    title_norm == city_token or city_matches_text(scope.target_city, title_norm)
                ):
                    lat, lon = extract_valid_coordinates(place)
                    if lat is not None and lon is not None:
                        city_center = (lat, lon)
                        break

        gmaps_key = (
            geocoding_api_key
            if geocoding_api_key is not None
            else settings.google_maps_api_key
        ).strip()
        if city_center is None and gmaps_key:
            geocoded_city = geocode_address_google(
                scope.target_city,
                target_city=scope.target_city,
                api_key=gmaps_key,
            )
            if geocoded_city is not None:
                city_center = (
                    geocoded_city["latitude"],
                    geocoded_city["longitude"],
                )

        if city_center is None:
            city_center = geocode_city_free(scope.target_city)

        # If initial text query yielded no city-matched places (for instance due to proxy IP drift),
        # retry once pinned explicitly to the target city's viewport via `ll`.
        if not filtered_results and city_center is not None:
            retry_params = {
                **params,
                "ll": f"@{city_center[0]},{city_center[1]},13z",
            }
            try:
                retry_payload = fetch_scrapingdog_json(
                    ENDPOINT_URL, retry_params, api_key=resolved_key
                )
                if isinstance(retry_payload, dict):
                    retry_results = [
                        p
                        for p in (retry_payload.get("search_results") or [])
                        if isinstance(p, dict)
                    ]
                    filtered_results = [
                        p
                        for p in retry_results
                        if not str(p.get("address") or "").strip()
                        or city_matches_text(scope.target_city, p.get("address"))
                    ]
            except Exception:  # noqa: BLE001 - keep primary result if ll retry fails
                pass

        items: list[dict[str, Any]] = []
        seen: set[str] = set()
        weighted_sum = 0.0
        total_weight = 0
        unweighted_ratings: list[float] = []
        geocode_attempts = 0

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

            lat, lon = extract_valid_coordinates(place)
            place_id = place.get("place_id")
            coordinate_source = "google_maps" if lat is not None else None
            addr = str(place.get("address") or "").strip()

            if (
                (lat is None or lon is None)
                and addr
                and gmaps_key
                and geocode_attempts < MAX_GEOCODE_LOOKUPS
            ):
                geocode_attempts += 1
                geocoded = geocode_address_google(
                    addr,
                    target_city=scope.target_city,
                    api_key=gmaps_key,
                    city_center=city_center,
                )
                if geocoded is not None:
                    lat = geocoded["latitude"]
                    lon = geocoded["longitude"]
                    place_id = place_id or geocoded.get("place_id")
                    coordinate_source = "geocoded"

            # Exclude competitors whose coordinates fall far outside the target city.
            if (
                lat is not None
                and lon is not None
                and city_center is not None
                and haversine_km(city_center[0], city_center[1], lat, lon) > MAX_CITY_RADIUS_KM
            ):
                continue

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
                    "place_id": place_id,
                    "rating": rating,
                    "reviews": reviews,
                    "type": place.get("type"),
                    "address": place.get("address"),
                    "open_state": place.get("open_state"),
                    "phone": place.get("phone"),
                    "website": place.get("website"),
                    "latitude": lat,
                    "longitude": lon,
                    "coordinate_source": coordinate_source,
                    "gps_coordinates": (
                        {"latitude": lat, "longitude": lon}
                        if lat is not None and lon is not None
                        else None
                    ),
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
                "target_city": scope.target_city,
                "city_center": (
                    {"latitude": city_center[0], "longitude": city_center[1]}
                    if city_center is not None
                    else None
                ),
                "country": resolved_geo.lower() if resolved_geo else None,
                "data_status": "available" if items else "empty",
                "is_mock": False,
                "items": items,
                "average_rating": avg_rating,
            },
            message=f"Fetched {len(items)} deduplicated Google Maps local competitor places in {scope.target_city}.",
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
