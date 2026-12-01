"""Regression tests for Google Maps Competitor Location Map data & geocoding."""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

from app.research.integrations import base as integration_base
from app.research.integrations import google_maps as gm
from app.research.normalizer import extract_valid_coordinates, normalize_integration_result
from app.research.schemas import ResearchScope


def test_jaipur_and_other_city_competitor_filtering_and_coordinates() -> None:
    """Target city filtering must keep matching city competitors and drop out-of-city/radius ones."""
    jaipur_scope = ResearchScope(
        product_category="Specialty Coffee",
        target_city="Jaipur",
        target_audience="Students",
    )

    jaipur_payload = {
        "search_results": [
            {
                "title": "Jaipur Roasters",
                "data_id": "d_jpr_1",
                "place_id": "ChIJ_jpr_1",
                "rating": 4.6,
                "reviews": 120,
                "address": "MI Road, Jaipur, Rajasthan",
                "gps_coordinates": {"latitude": 26.9124, "longitude": 75.7873},
            },
            {
                "title": "Delhi Coffee Hub",
                "data_id": "d_del_1",
                "place_id": "ChIJ_del_1",
                "rating": 4.9,
                "reviews": 500,
                "address": "Connaught Place, New Delhi",
                "gps_coordinates": {"latitude": 28.6315, "longitude": 77.2167},
            },
            {
                "title": "Misplaced Far Pin",
                "data_id": "d_far_1",
                "place_id": "ChIJ_far_1",
                "rating": 4.2,
                "reviews": 30,
                "address": "Jaipur Road, Far Out",
                "gps_coordinates": {"latitude": 19.0760, "longitude": 72.8777},  # Mumbai coords
            },
        ]
    }

    with patch.object(gm, "fetch_scrapingdog_json", return_value=jaipur_payload):
        res = gm.fetch_google_maps_data(jaipur_scope, api_key="sd-key", geocoding_api_key="")

    assert res.status == "success"
    assert isinstance(res.raw_data, dict)
    assert res.raw_data["target_city"] == "Jaipur"
    assert res.raw_data["city_center"] == {"latitude": 26.9124, "longitude": 75.7873}
    items = res.raw_data["items"]
    assert len(items) == 1
    assert items[0]["title"] == "Jaipur Roasters"
    assert items[0]["latitude"] == 26.9124
    assert items[0]["longitude"] == 75.7873
    assert items[0]["place_id"] == "ChIJ_jpr_1"

    # Switching to Austin returns Austin competitors only
    austin_scope = ResearchScope(
        product_category="Specialty Coffee",
        target_city="Austin",
        target_audience="Remote workers",
    )
    austin_payload = {
        "search_results": [
            {
                "title": "Austin Espresso",
                "data_id": "d_atx_1",
                "place_id": "ChIJ_atx_1",
                "rating": 4.7,
                "reviews": 210,
                "address": "Congress Ave, Austin, TX",
                "gps_coordinates": {"latitude": 30.2672, "longitude": -97.7431},
            },
            {
                "title": "Jaipur Roasters",
                "data_id": "d_jpr_1",
                "address": "MI Road, Jaipur, Rajasthan",
                "gps_coordinates": {"latitude": 26.9124, "longitude": 75.7873},
            },
        ]
    }
    with patch.object(gm, "fetch_scrapingdog_json", return_value=austin_payload):
        atx_res = gm.fetch_google_maps_data(austin_scope, api_key="sd-key", geocoding_api_key="")

    assert atx_res.status == "success"
    atx_items = atx_res.raw_data["items"]
    assert len(atx_items) == 1
    assert atx_items[0]["title"] == "Austin Espresso"
    assert atx_items[0]["latitude"] == 30.2672
    assert atx_items[0]["longitude"] == -97.7431


def test_missing_coordinates_geocode_fallback_and_rejection() -> None:
    """Geocodes missing coordinates when inside target city; rejects failed or out-of-city results."""
    scope = ResearchScope(
        product_category="Specialty Coffee",
        target_city="Jaipur",
        target_audience="Students",
    )
    maps_payload = {
        "search_results": [
            {
                "title": "Anchor Cafe",
                "data_id": "d1",
                "address": "Malviya Nagar, Jaipur",
                "gps_coordinates": {"latitude": 26.8549, "longitude": 75.8243},
            },
            {
                "title": "Address Only Jaipur",
                "data_id": "d2",
                "address": "Vaishali Nagar, Jaipur",
                "gps_coordinates": None,
            },
            {
                "title": "Failed Geocode Cafe",
                "data_id": "d3",
                "address": "Unmapped Lane, Jaipur",
                "gps_coordinates": None,
            },
        ]
    }

    def fake_geocode(address: str, *, target_city: str, **_: Any):
        if "Vaishali Nagar" in address:
            return {
                "latitude": 26.9116,
                "longitude": 75.7412,
                "place_id": "ChIJ_geocoded_2",
                "formatted_address": "Vaishali Nagar, Jaipur, Rajasthan",
            }
        return None

    with patch.object(gm, "fetch_scrapingdog_json", return_value=maps_payload):
        with patch.object(gm, "geocode_address_google", side_effect=fake_geocode):
            res = gm.fetch_google_maps_data(
                scope, api_key="sd-key", geocoding_api_key="gm-key"
            )

    items = res.raw_data["items"]
    assert len(items) == 3
    by_title = {item["title"]: item for item in items}
    assert by_title["Address Only Jaipur"]["latitude"] == 26.9116
    assert by_title["Address Only Jaipur"]["longitude"] == 75.7412
    assert by_title["Address Only Jaipur"]["place_id"] == "ChIJ_geocoded_2"
    assert by_title["Address Only Jaipur"]["coordinate_source"] == "geocoded"
    # Failed geocoding keeps coordinates None without inventing values
    assert by_title["Failed Geocode Cafe"]["latitude"] is None
    assert by_title["Failed Geocode Cafe"]["longitude"] is None

    # Also verify normalizer rejects invalid (0, 0) and out-of-range coordinates
    assert extract_valid_coordinates({"latitude": 0, "longitude": 0}) == (None, None)
    assert extract_valid_coordinates({"latitude": 95.0, "longitude": 75.0}) == (None, None)

    normalized = normalize_integration_result(res)
    norm_items = normalized.normalized_data["payload"]["items"]
    assert norm_items[1]["latitude"] == 26.9116
    assert norm_items[2]["latitude"] is None

    # Verify geocode_address_google rejects results outside target_city
    class FakeResp:
        def __init__(self, body: str) -> None:
            self._body = body.encode("utf-8")

        def read(self) -> bytes:
            return self._body

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    out_of_city_json = (
        '{"status": "OK", "results": [{"formatted_address": "New Delhi, India", '
        '"address_components": [{"long_name": "New Delhi"}], '
        '"geometry": {"location": {"lat": 28.6139, "lng": 77.2090}}}]}'
    )
    with patch.object(
        integration_base.urllib_request,
        "urlopen",
        return_value=FakeResp(out_of_city_json),
    ):
        assert (
            integration_base.geocode_address_google(
                "Some Address", target_city="Jaipur", api_key="gm-key"
            )
            is None
        )


def test_city_entity_extracts_city_center_and_triggers_ll_viewport_retry() -> None:
    """When Maps returns only a city boundary entity, capture city_center and retry pinned with `ll`."""
    scope = ResearchScope(
        product_category="Pharmacy",
        target_city="Ujjain",
        target_audience="Families",
    )

    city_only_payload = {
        "search_results": [
            {
                "title": "Ujjain",
                "address": "Madhya Pradesh, India",
                "gps_coordinates": {"latitude": 23.176467, "longitude": 75.788516},
            }
        ]
    }
    ll_retry_payload = {
        "search_results": [
            {
                "title": "Freeganj Care Pharmacy",
                "data_id": "d_ujj_1",
                "place_id": "ChIJ_ujj_1",
                "rating": 4.4,
                "reviews": 55,
                "address": "Freeganj, Ujjain, Madhya Pradesh 456010, India",
                "gps_coordinates": {"latitude": 23.1811, "longitude": 75.7892},
            }
        ]
    }

    calls: list[dict[str, Any]] = []

    def fake_fetch(_endpoint: str, params: dict[str, Any], api_key: str):
        calls.append(dict(params))
        return city_only_payload if len(calls) == 1 else ll_retry_payload

    with patch.object(gm, "fetch_scrapingdog_json", side_effect=fake_fetch):
        res = gm.fetch_google_maps_data(scope, api_key="sd-key", geocoding_api_key="")

    assert len(calls) == 2
    assert calls[1]["ll"] == "@23.176467,75.788516,13z"
    assert res.status == "success"
    assert res.raw_data["city_center"] == {"latitude": 23.176467, "longitude": 75.788516}
    assert len(res.raw_data["items"]) == 1
    assert res.raw_data["items"][0]["title"] == "Freeganj Care Pharmacy"
    assert res.raw_data["items"][0]["latitude"] == 23.1811
    assert res.raw_data["items"][0]["longitude"] == 75.7892
