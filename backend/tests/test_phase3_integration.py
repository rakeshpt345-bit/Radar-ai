"""Automated verification suite for RADAR AI Phase 3 LLM report integration."""

from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient

from app.api.dependencies import (
    get_orchestrator,
    get_repository,
    get_research_rate_limiter,
)
from app.core.rate_limit import SlidingWindowRateLimiter
from app.db.repository import utc_now_iso
from app.main import app
from app.research.llm_report import LLMConfig, REPORT_SECTIONS
from app.research.modules.base import run_research_module
from app.research.orchestrator import ResearchOrchestrator
from app.research.schemas import IntegrationResult, ResearchScope
from app.research.scoring import ScoringConfig
from tests.test_phase2_engine import InMemoryResearchRepository, make_auth_headers


def _build_sample_pipeline_steps():
    def demand_runner(scope: ResearchScope):
        return run_research_module(
            module="demand_analysis",
            source="scrapingdog_google_trends",
            priority="P0",
            fetcher=lambda _: IntegrationResult(
                module="demand_analysis",
                source="scrapingdog_google_trends",
                priority="P0",
                status="success",
                is_placeholder=False,
                endpoint_configured=True,
                api_key_configured=True,
                raw_data={
                    "interest_index": 76,
                    "items": [
                        {"term": scope.product_category, "value": 76},
                        {"term": f"{scope.product_category} {scope.target_city}", "value": 64},
                    ],
                },
                message="ok",
                fetched_at=utc_now_iso(),
            ),
            scope=scope,
        )

    def competitor_runner(scope: ResearchScope):
        return run_research_module(
            module="competitor_discovery",
            source="scrapingdog_google_search",
            priority="P0",
            fetcher=lambda _: IntegrationResult(
                module="competitor_discovery",
                source="scrapingdog_google_search",
                priority="P0",
                status="success",
                is_placeholder=False,
                endpoint_configured=True,
                api_key_configured=True,
                raw_data={
                    "items": [
                        {"title": "Local Roaster Co", "position": 1},
                        {"title": "City Brew Supply", "position": 2},
                    ]
                },
                message="ok",
                fetched_at=utc_now_iso(),
            ),
            scope=scope,
        )

    def product_runner(scope: ResearchScope):
        return run_research_module(
            module="product_intelligence",
            source="scrapingdog_blinkit_search",
            priority="P0",
            fetcher=lambda _: IntegrationResult(
                module="product_intelligence",
                source="scrapingdog_blinkit_search",
                priority="P0",
                status="success",
                is_placeholder=False,
                endpoint_configured=True,
                api_key_configured=True,
                raw_data={
                    "items": [
                        {"name": "Cold Brew Pack", "price": 249},
                    ]
                },
                message="ok",
                fetched_at=utc_now_iso(),
            ),
            scope=scope,
        )

    return (
        ("demand_analysis", demand_runner),
        ("competitor_discovery", competitor_runner),
        ("product_intelligence", product_runner),
    )


def test_phase3_llm_report_generation_and_persistence() -> None:
    """Verify orchestrator sends grounded evidence to LLM and persists 8-section report."""
    repo = InMemoryResearchRepository()
    captured_prompts: list[dict[str, str]] = []

    def fake_llm_caller(system_prompt: str, user_prompt: str, config: LLMConfig) -> str:
        captured_prompts.append({"system": system_prompt, "user": user_prompt})
        return json.dumps(
            {
                "executive_summary": "Grounded analysis for Specialty Coffee in Bengaluru.",
                "sections": {
                    key: {
                        "summary": f"Evidence-backed summary for {title}.",
                        "key_points": [f"Verified point for {key}."],
                    }
                    for key, title in REPORT_SECTIONS
                },
            }
        )

    orchestrator = ResearchOrchestrator(
        repository=repo,
        pipeline_steps=_build_sample_pipeline_steps(),
        scoring_config=ScoringConfig(min_required_dimensions=2),
        llm_config=LLMConfig(provider="openai", api_key="test-key", model="gpt-4o-mini"),
        llm_caller=fake_llm_caller,
    )

    app.dependency_overrides[get_repository] = lambda: repo
    app.dependency_overrides[get_orchestrator] = lambda: orchestrator
    app.dependency_overrides[get_research_rate_limiter] = lambda: SlidingWindowRateLimiter(
        max_requests=20, window_seconds=60
    )
    headers = make_auth_headers()

    try:
        with TestClient(app) as client:
            start_resp = client.post(
                "/api/v1/research",
                headers=headers,
                json={
                    "product_category": "Specialty Coffee",
                    "target_city": "Bengaluru",
                    "target_audience": "Remote workers",
                },
            )
            assert start_resp.status_code == 202
            research_id = start_resp.json()["research_id"]

            results_resp = client.get(
                f"/api/v1/research/{research_id}/results", headers=headers
            )
            assert results_resp.status_code == 200
            results_data = results_resp.json()
            assert results_data["status"] == "completed"
            assert results_data["opportunity_scoring"]["status"] == "scored"
            report_id = results_data["report_id"]
            assert report_id is not None

            # Verify report retrieval by both report_id and research_id
            for identifier in (report_id, research_id):
                rep_resp = client.get(f"/api/v1/reports/{identifier}", headers=headers)
                assert rep_resp.status_code == 200
                rep = rep_resp.json()
                assert rep["status"] == "completed"
                assert rep["llm_generated"] is True
                assert rep["executive_summary"] == "Grounded analysis for Specialty Coffee in Bengaluru."
                assert set(rep["sections"].keys()) == {key for key, _ in REPORT_SECTIONS}
                assert rep["sections"]["demand_analysis"]["data_available"] is True
                assert rep["sections"]["customer_pain_points"]["data_available"] is False
                assert rep["sections"]["customer_pain_points"]["unavailable_reason"]

        assert len(captured_prompts) == 1
        assert "Local Roaster Co" in captured_prompts[0]["user"]
        assert "Cold Brew Pack" in captured_prompts[0]["user"]
    finally:
        app.dependency_overrides.clear()


def test_phase3_llm_failure_is_isolated_without_losing_research_data() -> None:
    """Verify LLM failure yields honest llm_failed report while preserving job results."""
    repo = InMemoryResearchRepository()

    def failing_llm_caller(_: str, __: str, ___: LLMConfig) -> str:
        raise RuntimeError("Simulated LLM timeout")

    orchestrator = ResearchOrchestrator(
        repository=repo,
        pipeline_steps=_build_sample_pipeline_steps(),
        scoring_config=ScoringConfig(min_required_dimensions=2),
        llm_config=LLMConfig(provider="openai", api_key="test-key", model="gpt-4o-mini"),
        llm_caller=failing_llm_caller,
    )

    app.dependency_overrides[get_repository] = lambda: repo
    app.dependency_overrides[get_orchestrator] = lambda: orchestrator
    app.dependency_overrides[get_research_rate_limiter] = lambda: SlidingWindowRateLimiter(
        max_requests=20, window_seconds=60
    )
    headers = make_auth_headers()

    try:
        with TestClient(app) as client:
            start_resp = client.post(
                "/api/v1/research",
                headers=headers,
                json={
                    "product_category": "Specialty Coffee",
                    "target_city": "Bengaluru",
                    "target_audience": "Remote workers",
                },
            )
            research_id = start_resp.json()["research_id"]

            job = client.get(
                f"/api/v1/research/{research_id}/results", headers=headers
            ).json()
            assert job["status"] == "completed"
            assert job["opportunity_scoring"]["status"] == "scored"
            assert any(err["module"] == "llm_report" for err in job["errors"])

            rep = client.get(f"/api/v1/reports/{research_id}", headers=headers).json()
            assert rep["status"] == "llm_failed"
            assert rep["llm_generated"] is False
            assert "Simulated LLM timeout" in rep["error"]
            assert set(rep["sections"].keys()) == {key for key, _ in REPORT_SECTIONS}
    finally:
        app.dependency_overrides.clear()


def test_calibrated_scoring_rewards_high_demand_and_stockout_gaps() -> None:
    """Verify high-demand scale categories with real stockout/pain signals score moderate/high."""
    from app.research.scoring import calculate_opportunity_scores

    scoring, _ = calculate_opportunity_scores(
        research_id="res_scale_test",
        scope=ResearchScope(
            product_category="Protein Powder",
            target_city="Jaipur",
            target_audience="Gym goers",
        ),
        metrics={
            "demand_metrics": {"available": True, "interest_index": 82.0, "record_count": 10},
            "competition_metrics": {
                "available": True,
                "online_competitor_count": 12,
                "local_competitor_count": 18,
                "average_local_rating": 4.0,
            },
            "product_metrics": {
                "available": True,
                "primary_platform_product_count": 20,
                "cross_platform_product_count": 30,
                "out_of_stock_ratio": 0.25,
                "unique_brand_count": 5,
            },
            "customer_pain_metrics": {
                "available": True,
                "review_count": 18,
                "negative_sentiment_ratio": 0.30,
            },
        },
        created_at=utc_now_iso(),
    )
    assert scoring["status"] == "scored"
    assert scoring["overall_score"] >= 60.0
    assert scoring["tier"] in {"moderate", "high"}


def test_google_maps_reviews_excludes_3_star_neutral_from_negative_ratio() -> None:
    """Regression test (Bug 1): 3-star neutral reviews must not count as negative."""
    from unittest.mock import patch
    from app.research.integrations import google_maps_reviews as gmr

    scope = ResearchScope(
        product_category="Specialty Coffee",
        target_city="Jaipur",
        target_audience="Students",
    )

    def fake_fetch(endpoint_url: str, params: dict[str, Any], api_key: str, **_: Any):
        if endpoint_url == gmr.GOOGLE_MAPS_ENDPOINT:
            return {
                "search_results": [
                    {"title": "Cafe One", "data_id": "place_1", "reviews": 50},
                ]
            }
        sort_by = params.get("sort_by")
        if sort_by == "qualityScore":
            return {
                "reviews_results": [
                    {"review_id": "r1", "rating": 5, "snippet": "Great coffee", "date": "1d ago", "user": {"name": "A"}},
                    {"review_id": "r2", "rating": 4, "snippet": "Good spot", "date": "2d ago", "user": {"name": "B"}},
                    {"review_id": "r3", "rating": 3, "snippet": "Okay, average", "date": "3d ago", "user": {"name": "C"}},
                    {"review_id": "r_unrated", "rating": None, "snippet": "No rating", "date": "4d ago", "user": {"name": "D"}},
                ]
            }
        return {
            "reviews_results": [
                {"review_id": "r4", "rating": 2, "snippet": "Slow service", "date": "5d ago", "user": {"name": "E"}},
                {"review_id": "r5", "rating": 1, "snippet": "Cold drink", "date": "6d ago", "user": {"name": "F"}},
                {"review_id": "r3", "rating": 3, "snippet": "Okay, average", "date": "3d ago", "user": {"name": "C"}},
            ]
        }

    with patch.object(gmr, "fetch_scrapingdog_json", side_effect=fake_fetch):
        result = gmr.fetch_google_maps_reviews_data(scope, api_key="test-key")

    assert result.status == "success"
    assert isinstance(result.raw_data, dict)
    # 5 valid rated reviews (1, 2, 3, 4, 5) after deduplicating r3 and excluding unrated:
    # Only 1-star and 2-star count as negative -> 2 / 5 = 0.4
    assert result.raw_data["negative_sentiment_ratio"] == 0.4
    assert result.raw_data["sentiment_breakdown"] == {
        "negative": 2,
        "neutral": 1,
        "positive": 2,
        "rated_total": 5,
    }
    categories = {item["rating"]: item["category"] for item in result.raw_data["items"]}
    assert categories[3] == "Neutral (3 stars)"
    assert categories[2] == "Negative (1-2 stars)"
    assert categories[5] == "Positive (4-5 stars)"
    assert categories[None] == "Uncategorized"


def test_google_trends_city_geo_filtering_and_city_match() -> None:
    """Regression test (Bug 2): geo and region=CITY are passed and city interest matched."""
    from unittest.mock import patch
    from app.research.integrations import google_trends as gt

    scope = ResearchScope(
        product_category="Specialty Coffee",
        target_city="Jaipur",
        target_audience="Students",
    )
    recorded_calls: list[tuple[str, dict[str, Any]]] = []

    def fake_fetch(endpoint_url: str, params: dict[str, Any], api_key: str, **_: Any):
        recorded_calls.append((endpoint_url, dict(params)))
        if params.get("data_type") == "TIMESERIES":
            return {
                "interest_over_time": {
                    "timeline_data": [
                        {"date": "Jan 2026", "values": [{"extracted_value": 50}]},
                        {"date": "Feb 2026", "values": [{"extracted_value": 60}]},
                    ]
                }
            }
        return {
            "interest_by_region": [
                {"location": "Mumbai", "extracted_value": 90, "geo": "IN-MH"},
                {"location": "Jaipur", "extracted_value": 74, "geo": "IN-RJ"},
            ]
        }

    with patch.object(gt, "fetch_scrapingdog_json", side_effect=fake_fetch):
        result = gt.fetch_google_trends_data(scope, api_key="test-key")

    assert result.status == "success"
    assert result.source == "scrapingdog_google_trends"
    assert isinstance(result.raw_data, dict)
    assert result.raw_data["geo"] == "IN"
    assert result.raw_data["geo_level"] == "city"
    assert result.raw_data["city_interest_index"] == 74.0
    assert result.raw_data["interest_index"] == 74.0
    assert result.raw_data["timeseries_interest_index"] == 55.0
    assert result.raw_data["is_estimated_proxy"] is False
    assert result.raw_data["data_origin"] == "google_trends"
    assert recorded_calls[0][1]["geo"] == "IN"
    assert recorded_calls[1][1]["data_type"] == "GEO_MAP_0"
    assert recorded_calls[1][1]["geo"] == "IN"
    assert recorded_calls[1][1]["region"] == "CITY"


def test_google_trends_fallback_distinguishes_estimated_proxy() -> None:
    """Regression test (Bug 2): API failure falls back to clearly marked estimated proxy."""
    from unittest.mock import patch
    from app.research.integrations import google_trends as gt

    scope = ResearchScope(
        product_category="Specialty Coffee",
        target_city="Austin",
        target_audience="Remote workers",
    )
    recorded_calls: list[tuple[str, dict[str, Any]]] = []

    def fake_fetch(endpoint_url: str, params: dict[str, Any], api_key: str, **_: Any):
        recorded_calls.append((endpoint_url, dict(params)))
        if endpoint_url == gt.ENDPOINT_URL:
            raise RuntimeError("HTTP 400: upstream error")
        return {
            "organic_results": [{"title": "Austin Coffee Guide"}] * 5,
            "local_results": [{"title": "Local Roaster"}],
            "peopleAlsoAskedFor": [{"question": "Best specialty coffee in Austin?"}],
        }

    with patch.object(gt, "fetch_scrapingdog_json", side_effect=fake_fetch):
        result = gt.fetch_google_trends_data(scope, api_key="test-key")

    assert result.status == "success"
    assert result.source == "scrapingdog_google_search_demand_proxy"
    assert isinstance(result.raw_data, dict)
    assert result.raw_data["is_estimated_proxy"] is True
    assert result.raw_data["data_origin"] == "estimated_search_proxy"
    assert result.raw_data["demand_mode"] == "google_search_proxy"
    assert result.raw_data["geo"] == "US"
    assert "Estimated Demand Proxy" in result.message
    assert recorded_calls[0][1]["geo"] == "US"
    assert recorded_calls[1][1]["country"] == "us"


def test_google_trends_missing_or_unsupported_location_fails_honestly() -> None:
    """Regression test (Bug 2): missing/unsupported city does not fabricate demand data."""
    from unittest.mock import patch
    from app.research.integrations import google_trends as gt

    missing_city_scope = ResearchScope.model_construct(
        product_category="Specialty Coffee",
        target_city="   ",
        target_audience="Remote workers",
    )
    missing_res = gt.fetch_google_trends_data(missing_city_scope, api_key="test-key")
    assert missing_res.status == "failed"
    assert missing_res.raw_data is None
    assert "Missing target_city" in (missing_res.error or "")

    unsupported_scope = ResearchScope(
        product_category="Specialty Coffee",
        target_city="Atlantis",
        target_audience="Remote workers",
    )
    with patch.object(gt, "fetch_scrapingdog_json", return_value={"search_results": []}):
        unsupported_res = gt.fetch_google_trends_data(unsupported_scope, api_key="test-key")
    assert unsupported_res.status == "failed"
    assert unsupported_res.raw_data is None
    assert "Unsupported or unresolvable target_city" in (unsupported_res.error or "")


def test_float_rating_sentiment_thresholds_across_pipeline() -> None:
    """Verify float boundaries: <=2.5 negative, (2.5, 3.5) neutral, >=3.5 positive."""
    from app.research.normalizer import classify_review_rating, summarize_review_sentiment

    assert classify_review_rating(2.5) == "negative"
    assert classify_review_rating(2.6) == "neutral"
    assert classify_review_rating(3.0) == "neutral"
    assert classify_review_rating(3.4) == "neutral"
    assert classify_review_rating(3.5) == "positive"

    summary = summarize_review_sentiment(
        [
            {"rating": 2.5},
            {"rating": 3.0},
            {"rating": 3.4},
            {"rating": 3.5},
        ]
    )
    assert summary["negative_reviews"] == 1
    assert summary["neutral_reviews"] == 2
    assert summary["positive_reviews"] == 1
    assert summary["pain_point_count"] == 1
    assert summary["negative_sentiment_ratio"] == 0.25
