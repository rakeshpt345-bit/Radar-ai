"""Automated verification suite for RADAR AI Phase 2 backend and research engine."""

from __future__ import annotations

import copy
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi.testclient import TestClient

from app.api.dependencies import (
    get_orchestrator,
    get_repository,
    get_research_rate_limiter,
)
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import create_access_token
from app.db.repository import DatabaseUnavailableError, DuplicateEmailError, utc_now_iso
from app.main import app
from app.research.integrations import (
    fetch_blinkit_search_data,
    fetch_google_maps_data,
    fetch_google_maps_reviews_data,
    fetch_google_search_data,
    fetch_google_trends_data,
    fetch_instamart_data,
)
from app.research.llm_report import LLMConfig
from app.research.modules.base import run_research_module
from app.research.normalizer import normalize_integration_result
from app.research.orchestrator import ResearchOrchestrator, build_initial_research_record
from app.research.schemas import IntegrationResult, ResearchScope
from app.research.scoring import ScoringConfig


class InMemoryResearchRepository:
    """In-memory test double mimicking ResearchRepository MongoDB operations."""

    def __init__(self) -> None:
        self.users: dict[str, dict[str, Any]] = {}
        self.research_jobs: dict[str, dict[str, Any]] = {}
        self.opportunities: dict[str, dict[str, Any]] = {}
        self.reports: dict[str, dict[str, Any]] = {}

    def create_user(self, user: dict[str, Any]) -> dict[str, Any]:
        email = user["email"].strip().lower()
        for existing in self.users.values():
            if existing["email"] == email:
                raise DuplicateEmailError("An account with this email already exists.")
        self.users[user["user_id"]] = copy.deepcopy(user)
        return copy.deepcopy(user)

    def get_user_by_email(self, email: str) -> Optional[dict[str, Any]]:
        norm = email.strip().lower()
        for user in self.users.values():
            if user["email"] == norm:
                return copy.deepcopy(user)
        return None

    def get_user_by_id(self, user_id: str) -> Optional[dict[str, Any]]:
        user = self.users.get(user_id)
        return copy.deepcopy(user) if user else None

    def create_research_job(self, record: dict[str, Any]) -> dict[str, Any]:
        self.research_jobs[record["research_id"]] = copy.deepcopy(record)
        return copy.deepcopy(record)

    def update_research_job(
        self, research_id: str, updates: dict[str, Any]
    ) -> Optional[dict[str, Any]]:
        if research_id not in self.research_jobs:
            return None
        job = self.research_jobs[research_id]
        job.update(copy.deepcopy(updates))
        job["updated_at"] = utc_now_iso()
        return copy.deepcopy(job)

    def get_research_job(self, research_id: str) -> Optional[dict[str, Any]]:
        job = self.research_jobs.get(research_id)
        return copy.deepcopy(job) if job else None

    def list_research_history(
        self,
        limit: int = 20,
        skip: int = 0,
        user_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        items = list(self.research_jobs.values())
        if user_id is not None:
            items = [item for item in items if item.get("user_id") == user_id]
        ordered = sorted(
            items,
            key=lambda item: item["created_at"],
            reverse=True,
        )
        return [copy.deepcopy(item) for item in ordered[skip : skip + limit]]

    def save_opportunities(self, opportunities: list[dict[str, Any]]) -> None:
        for item in opportunities:
            self.opportunities[item["opportunity_id"]] = copy.deepcopy(item)

    def list_opportunities(
        self,
        research_id: Optional[str] = None,
        limit: int = 20,
        skip: int = 0,
        user_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        items = list(self.opportunities.values())
        if user_id is not None:
            items = [i for i in items if i.get("user_id") == user_id]
        if research_id:
            items = [i for i in items if i["research_id"] == research_id]
        items.sort(key=lambda i: i["created_at"], reverse=True)
        return [copy.deepcopy(i) for i in items[skip : skip + limit]]

    def get_opportunity(self, opportunity_id: str) -> Optional[dict[str, Any]]:
        item = self.opportunities.get(opportunity_id)
        return copy.deepcopy(item) if item else None

    def save_report(self, report: dict[str, Any]) -> dict[str, Any]:
        self.reports[report["research_id"]] = copy.deepcopy(report)
        return copy.deepcopy(report)

    def get_report(self, identifier: str) -> Optional[dict[str, Any]]:
        for report in self.reports.values():
            if report["report_id"] == identifier or report["research_id"] == identifier:
                return copy.deepcopy(report)
        return None


def make_auth_headers(user_id: str = "user_test_1", email: str = "tester@example.com") -> dict[str, str]:
    """Create valid Bearer JWT headers for test requests."""
    token = create_access_token(user_id=user_id, email=email)
    return {"Authorization": f"Bearer {token}"}


def test_registered_endpoints_match_phase2_spec() -> None:
    """Verify registered endpoints match Phase 2 + Phase 3 auth contract."""
    openapi_paths = app.openapi()["paths"]
    registered = {
        (path, method.upper())
        for path, operations in openapi_paths.items()
        for method in operations.keys()
    }

    expected = {
        ("/health", "GET"),
        ("/api/v1/auth/register", "POST"),
        ("/api/v1/auth/login", "POST"),
        ("/api/v1/auth/me", "GET"),
        ("/api/v1/research", "POST"),
        ("/api/v1/research/{research_id}", "GET"),
        ("/api/v1/research/{research_id}/results", "GET"),
        ("/api/v1/opportunities", "GET"),
        ("/api/v1/opportunities/{opportunity_id}", "GET"),
        ("/api/v1/reports/{report_id}", "GET"),
        ("/api/v1/history", "GET"),
    }
    assert registered == expected


def test_scrapingdog_placeholders_do_not_invent_data() -> None:
    """Ensure all 6 Scrapingdog placeholders stay unconfigured and return no mock data."""
    scope = ResearchScope(
        product_category="Specialty Coffee",
        target_city="Bengaluru",
        target_audience="Remote workers",
    )
    fetchers = [
        fetch_google_trends_data,
        fetch_google_search_data,
        fetch_blinkit_search_data,
        fetch_google_maps_data,
        fetch_google_maps_reviews_data,
        fetch_instamart_data,
    ]
    for fetcher in fetchers:
        result = fetcher(scope, api_key="")
        assert result.status == "not_configured"
        assert result.is_placeholder is True
        assert result.api_key_configured is False
        assert result.raw_data is None


def test_end_to_end_research_flow_with_placeholders() -> None:
    """Verify POST -> background execution -> status/results/opportunities/report/history."""
    repo = InMemoryResearchRepository()
    placeholder_steps = tuple(
        (
            name,
            lambda s, fn=fetcher: run_research_module(
                module=name,
                source=name,
                priority="P0",
                fetcher=lambda sc, f=fn: f(sc, api_key=""),
                scope=s,
            ),
        )
        for name, fetcher in (
            ("demand_analysis", fetch_google_trends_data),
            ("competitor_discovery", fetch_google_search_data),
            ("product_intelligence", fetch_blinkit_search_data),
            ("local_competition", fetch_google_maps_data),
            ("customer_pain_analysis", fetch_google_maps_reviews_data),
            ("cross_platform_intelligence", fetch_instamart_data),
        )
    )
    app.dependency_overrides[get_repository] = lambda: repo
    app.dependency_overrides[get_orchestrator] = lambda: ResearchOrchestrator(
        repository=repo,
        pipeline_steps=placeholder_steps,
        llm_config=LLMConfig(api_key=""),
    )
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
                    "product_category": "  Ergonomic Chairs  ",
                    "target_city": "Austin",
                    "target_audience": "Remote workers",
                },
            )
            assert start_resp.status_code == 202
            start_data = start_resp.json()
            research_id = start_data["research_id"]
            assert start_data["status"] == "pending"
            assert start_data["input"]["product_category"] == "Ergonomic Chairs"

            # Starlette TestClient runs BackgroundTasks before returning.
            status_resp = client.get(f"/api/v1/research/{research_id}", headers=headers)
            assert status_resp.status_code == 200
            status_data = status_resp.json()
            assert status_data["status"] == "completed"
            assert status_data["current_step"] == "completed"
            assert all(
                val == "not_configured"
                for val in status_data["modules_status"].values()
            )

            results_resp = client.get(
                f"/api/v1/research/{research_id}/results", headers=headers
            )
            assert results_resp.status_code == 200
            results_data = results_resp.json()
            assert results_data["opportunity_scoring"]["status"] == "insufficient_data"
            assert results_data["opportunity_scoring"]["overall_score"] is None
            assert (
                results_data["metrics"]["data_sufficiency"]["modules_with_data"] == 0
            )

            opp_resp = client.get("/api/v1/opportunities", headers=headers)
            assert opp_resp.status_code == 200
            assert opp_resp.json()["items"] == []

            report_resp = client.get(f"/api/v1/reports/{research_id}", headers=headers)
            assert report_resp.status_code == 200
            report_data = report_resp.json()
            assert report_data["llm_generated"] is False
            assert report_data["status"] in {
                "llm_not_configured",
                "llm_failed",
                "completed",
            }

            history_resp = client.get("/api/v1/history", headers=headers)
            assert history_resp.status_code == 200
            history_items = history_resp.json()["items"]
            assert len(history_items) == 1
            assert history_items[0]["research_id"] == research_id
    finally:
        app.dependency_overrides.clear()


def test_normalization_and_module_failure_isolation() -> None:
    """Verify sanitizer cleans non-finite floats and one crashing module won't abort."""
    bad_payload_result = IntegrationResult(
        module="demand_analysis",
        source="scrapingdog_google_trends",
        priority="P0",
        status="success",
        is_placeholder=False,
        endpoint_configured=True,
        api_key_configured=True,
        raw_data={"interest_index": 74.5, "noise": float("nan"), "label": "  coffee  "},
        message="ok",
        fetched_at=datetime.now(timezone.utc).isoformat(),
    )
    normalized = normalize_integration_result(bad_payload_result)
    assert normalized.data_available is True
    assert normalized.normalized_data is not None
    assert normalized.normalized_data["payload"]["label"] == "coffee"
    assert "noise" not in normalized.normalized_data["payload"]
    assert len(normalized.validation_warnings) == 1

    repo = InMemoryResearchRepository()
    scope = ResearchScope(
        product_category="Cold Brew",
        target_city="Jaipur",
        target_audience="Students",
    )
    research_id = "res_partial_failure"
    repo.create_research_job(build_initial_research_record(research_id, scope))

    def ok_demand(s: ResearchScope):
        return normalize_integration_result(
            IntegrationResult(
                module="demand_analysis",
                source="scrapingdog_google_trends",
                priority="P0",
                status="success",
                is_placeholder=False,
                endpoint_configured=True,
                api_key_configured=True,
                raw_data={"interest_index": 80, "items": [{"term": "cold brew"}]},
                message="ok",
                fetched_at=utc_now_iso(),
            )
        )

    def crashing_competitor(s: ResearchScope):
        raise RuntimeError("Upstream timeout")

    def ok_products(s: ResearchScope):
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
                raw_data={"items": [{"sku": "1"}, {"sku": "2"}]},
                message="ok",
                fetched_at=utc_now_iso(),
            ),
            scope=s,
        )

    orchestrator = ResearchOrchestrator(
        repository=repo,
        pipeline_steps=(
            ("demand_analysis", ok_demand),
            ("competitor_discovery", crashing_competitor),
            ("product_intelligence", ok_products),
        ),
        scoring_config=ScoringConfig(min_required_dimensions=2),
    )
    final_job = orchestrator.run_research(research_id)
    assert final_job is not None
    assert final_job["status"] == "completed"
    assert final_job["modules_status"]["competitor_discovery"] == "failed"
    assert len(final_job["errors"]) == 1
    assert final_job["opportunity_scoring"]["status"] == "scored"
    assert final_job["opportunity_scoring"]["overall_score"] is not None
    assert len(final_job["opportunity_ids"]) == 1

    opp_id = final_job["opportunity_ids"][0]
    persisted_opp = repo.get_opportunity(opp_id)
    assert persisted_opp is not None
    assert persisted_opp["overall_score"] == final_job["opportunity_scoring"]["overall_score"]


def test_validation_404_and_db_unavailable_handling() -> None:
    """Verify input validation, 404 responses, and sanitized 503 when MongoDB is unavailable."""
    repo = InMemoryResearchRepository()
    app.dependency_overrides[get_repository] = lambda: repo
    app.dependency_overrides[get_research_rate_limiter] = lambda: SlidingWindowRateLimiter(
        max_requests=20, window_seconds=60
    )
    headers = make_auth_headers()

    try:
        with TestClient(app) as client:
            invalid_resp = client.post(
                "/api/v1/research",
                headers=headers,
                json={
                    "product_category": "   ",
                    "target_city": "Austin",
                    "target_audience": "Developers",
                },
            )
            assert invalid_resp.status_code == 422

            assert client.get("/api/v1/research/missing", headers=headers).status_code == 404
            assert client.get("/api/v1/research/missing/results", headers=headers).status_code == 404
            assert client.get("/api/v1/opportunities/missing", headers=headers).status_code == 404
            assert client.get("/api/v1/reports/missing", headers=headers).status_code == 404

        class FailingRepo(InMemoryResearchRepository):
            def list_research_history(self, limit: int = 20, skip: int = 0, user_id: Optional[str] = None):
                raise DatabaseUnavailableError("Simulated MongoDB outage at mongodb://secret-host:27017")

        app.dependency_overrides[get_repository] = lambda: FailingRepo()
        with TestClient(app) as client:
            resp = client.get("/api/v1/history", headers=headers)
            assert resp.status_code == 503
            body = resp.json()
            assert "secret-host" not in str(body)
            assert "error" not in body
    finally:
        app.dependency_overrides.clear()


def test_review_sentiment_classification_excludes_3_star_from_pain_points() -> None:
    """Verify 1-2 star negative, 3-star neutral (excluded from pain points), and 4-5 star positive."""
    from app.research.llm_report import build_llm_evidence_payload
    from app.research.modules.customer_pain_analysis import run_customer_pain_analysis

    repo = InMemoryResearchRepository()
    scope = ResearchScope(
        product_category="Specialty Coffee",
        target_city="Jaipur",
        target_audience="Remote workers",
    )
    research_id = "res_sentiment_check"
    repo.create_research_job(build_initial_research_record(research_id, scope))

    def ok_demand(s: ResearchScope):
        return normalize_integration_result(
            IntegrationResult(
                module="demand_analysis",
                source="scrapingdog_google_trends",
                priority="P0",
                status="success",
                is_placeholder=False,
                endpoint_configured=True,
                api_key_configured=True,
                raw_data={"interest_index": 70.0, "items": [{"date": "2026-11", "value": 70}]},
                message="ok",
                fetched_at=utc_now_iso(),
            )
        )

    def pain_reviews(s: ResearchScope):
        return run_customer_pain_analysis(
            s,
            fetcher=lambda _: IntegrationResult(
                module="customer_pain_analysis",
                source="scrapingdog_google_maps_reviews",
                priority="P1",
                status="success",
                is_placeholder=False,
                endpoint_configured=True,
                api_key_configured=True,
                raw_data={
                    "items": [
                        {"rating": 1, "snippet": "Burnt coffee"},
                        {"rating": 2, "snippet": "Long wait"},
                        {"rating": 3, "snippet": "Average experience"},
                        {"rating": 4, "snippet": "Nice ambiance"},
                        {"rating": 5, "snippet": "Excellent brew"},
                    ]
                },
                message="ok",
                fetched_at=utc_now_iso(),
            ),
        )

    orchestrator = ResearchOrchestrator(
        repository=repo,
        pipeline_steps=(
            ("demand_analysis", ok_demand),
            ("customer_pain_analysis", pain_reviews),
        ),
        scoring_config=ScoringConfig(min_required_dimensions=2),
    )
    final_job = orchestrator.run_research(research_id)
    assert final_job is not None
    assert final_job["status"] == "completed"

    pain_norm = final_job["normalized_data"]["modules"]["customer_pain_analysis"][
        "normalized_data"
    ]["payload"]
    sentiments_by_rating = {item["rating"]: item["sentiment"] for item in pain_norm["items"]}
    assert sentiments_by_rating == {
        1: "negative",
        2: "negative",
        3: "neutral",
        4: "positive",
        5: "positive",
    }

    pain_metrics = final_job["metrics"]["customer_pain_metrics"]
    assert pain_metrics["negative_reviews"] == 2
    assert pain_metrics["neutral_reviews"] == 1
    assert pain_metrics["positive_reviews"] == 2
    assert pain_metrics["pain_point_count"] == 2
    # Only 1-star and 2-star count as negative -> 2 / 5 = 0.4
    assert pain_metrics["negative_sentiment_ratio"] == 0.4

    # Opportunity pain dimension reflects 0.4 ratio (25 + 0.4 * 120 = 73.0), not 0.6 (97.0)
    pain_dim = final_job["opportunity_scoring"]["dimensions"]["customer_pain_points"]
    assert pain_dim["score"] == 73.0

    # LLM evidence keeps only <3-star reviews in pain_point_reviews and labels 3-star neutral
    llm_evidence = build_llm_evidence_payload(final_job)
    pain_ev = llm_evidence["modules_evidence"]["customer_pain_analysis"]["evidence"]
    assert [r["rating"] for r in pain_ev["pain_point_reviews"]] == [1, 2]
    assert [r["rating"] for r in pain_ev["neutral_reviews"]] == [3]
    assert pain_ev["positive_reviews_count"] == 2


def test_data_accuracy_parsing_dedup_units_empty_and_score_bounds() -> None:
    """Audit regression: malformed numbers, null vs 0, duplicates, units, empty payloads, bounds."""
    from app.research.llm_report import validate_report_grounding
    from app.research.metrics import calculate_market_metrics
    from app.research.scoring import calculate_opportunity_scores
    from app.research.normalizer import (
        parse_count,
        parse_price,
        parse_rating,
        parse_unit,
    )

    # 1. Price, rating, count, and unit parsers
    assert parse_price("₹1,299") == 1299.0
    assert parse_price(0) is None
    assert parse_price(-50) is None
    assert parse_price(None) is None
    assert parse_rating("4.3") == 4.3
    assert parse_rating(0) is None
    assert parse_rating(6.0) is None
    assert parse_count("1.2K") == 1200
    assert parse_count("1,250") == 1250
    assert parse_count("bad") is None
    assert parse_unit("0.5 kg") == {"normalized_quantity": 500.0, "normalized_unit": "g"}
    assert parse_unit("1 L") == {"normalized_quantity": 1000.0, "normalized_unit": "ml"}

    # 2. Deduplication, null vs zero exclusion from averages, and weighted ratings
    prod_mod = normalize_integration_result(
        IntegrationResult(
            module="product_intelligence",
            source="scrapingdog_blinkit_search",
            priority="P0",
            status="success",
            is_placeholder=False,
            endpoint_configured=True,
            api_key_configured=True,
            raw_data={
                "items": [
                    {"product_id": "p1", "name": "Coffee", "brand": "Roast", "unit": "500 g", "price": "₹500", "in_stock": True},
                    {"product_id": "p1", "name": "Coffee", "brand": "Roast", "unit": "500 g", "price": "₹500", "in_stock": True},
                    {"product_id": "p2", "name": "ZeroPrice", "brand": "Roast", "unit": "1 kg", "price": 0, "in_stock": False},
                    {"product_id": "p3", "name": "MissingPrice", "brand": "Bean", "unit": "250 g", "price": None, "in_stock": True},
                ]
            },
            message="ok",
            fetched_at=utc_now_iso(),
        )
    )
    assert prod_mod.record_count == 3  # p1 deduplicated
    prod_payload = prod_mod.normalized_data["payload"]
    # Zero/None prices must NOT drag down average_price -> average is strictly 500.0
    assert prod_payload["average_price"] == 500.0
    assert prod_payload["items"][1]["price"] is None
    assert prod_payload["items"][1]["normalized_quantity"] == 1000.0
    assert prod_payload["items"][1]["normalized_unit"] == "g"

    maps_mod = normalize_integration_result(
        IntegrationResult(
            module="local_competition",
            source="scrapingdog_google_maps",
            priority="P1",
            status="success",
            is_placeholder=False,
            endpoint_configured=True,
            api_key_configured=True,
            raw_data={
                "items": [
                    {"data_id": "d1", "title": "Shop A", "rating": 4.8, "reviews": "1.2K"},
                    {"data_id": "d1", "title": "Shop A", "rating": 4.8, "reviews": "1.2K"},
                    {"data_id": "d2", "title": "Shop B", "rating": 2.0, "reviews": 100},
                    {"data_id": "d3", "title": "Shop C", "rating": 0, "reviews": 50},
                ]
            },
            message="ok",
            fetched_at=utc_now_iso(),
        )
    )
    assert maps_mod.record_count == 3  # d1 deduplicated
    # Review-weighted rating: (4.8 * 1200 + 2.0 * 100) / 1300 = 4.58 (d3 rating=0 excluded)
    assert maps_mod.normalized_data["payload"]["average_rating"] == 4.58

    # 3. Empty responses cause no ZeroDivisionError and stay unavailable
    empty_trends = normalize_integration_result(
        IntegrationResult(
            module="demand_analysis",
            source="scrapingdog_google_trends",
            priority="P0",
            status="success",
            is_placeholder=False,
            endpoint_configured=True,
            api_key_configured=True,
            raw_data={"items": []},
            message="empty",
            fetched_at=utc_now_iso(),
        )
    )
    assert empty_trends.data_available is False

    metrics = calculate_market_metrics(
        {
            "demand_analysis": empty_trends,
            "product_intelligence": prod_mod,
            "local_competition": maps_mod,
        },
        min_required_dimensions=2,
    )
    assert metrics["demand_metrics"]["available"] is False
    assert metrics["competition_metrics"]["average_local_rating"] == 4.58
    assert metrics["product_metrics"]["average_price"] == 500.0

    # 4. Score bounds [0, 100] and confidence [0, 1]
    scope = ResearchScope(
        product_category="Coffee",
        target_city="Jaipur",
        target_audience="Students",
    )
    scoring, _ = calculate_opportunity_scores(
        research_id="res_audit",
        scope=scope,
        metrics=metrics,
        config=ScoringConfig(min_required_dimensions=2),
        created_at=utc_now_iso(),
    )
    assert scoring["status"] == "scored"
    assert 0.0 <= scoring["overall_score"] <= 100.0
    assert 0.0 <= scoring["confidence"] <= 1.0

    # 5. LLM numeric consistency validator flags mismatched score mentions
    warnings = validate_report_grounding(
        sections={"market_overview": {"summary": "Overall score is 95/100.", "key_points": []}},
        executive_summary="Summary",
        verified_metrics={"overall_score": 52.0, "demand_interest_index": None},
    )
    assert len(warnings) == 1
    assert "differs from verified overall_score" in warnings[0]
