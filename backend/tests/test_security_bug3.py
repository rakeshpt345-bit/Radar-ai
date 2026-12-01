"""Security regression tests for RADAR AI Bug 3 (JWT auth, ownership, rate limiting)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.api.dependencies import (
    get_orchestrator,
    get_repository,
    get_research_rate_limiter,
)
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import create_access_token, decode_access_token
from app.main import app
from app.research.llm_report import LLMConfig
from app.research.orchestrator import ResearchOrchestrator
from app.research.scoring import ScoringConfig
from tests.test_phase2_engine import InMemoryResearchRepository
from tests.test_phase3_integration import _build_sample_pipeline_steps


def _register_and_get_headers(
    client: TestClient, email: str, password: str = "StrongPass123!"
) -> tuple[str, dict[str, str]]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "name": email.split("@")[0]},
    )
    assert resp.status_code == 201
    data = resp.json()
    return data["user"]["user_id"], {"Authorization": f"Bearer {data['access_token']}"}


def test_unauthorized_access_rejected_on_all_protected_endpoints() -> None:
    """Requests without a valid JWT Bearer token must fail with 401."""
    repo = InMemoryResearchRepository()
    app.dependency_overrides[get_repository] = lambda: repo
    app.dependency_overrides[get_research_rate_limiter] = lambda: SlidingWindowRateLimiter(
        max_requests=10, window_seconds=60
    )

    try:
        with TestClient(app) as client:
            protected_gets = [
                "/api/v1/auth/me",
                "/api/v1/research/any_id",
                "/api/v1/research/any_id/results",
                "/api/v1/history",
                "/api/v1/opportunities",
                "/api/v1/opportunities/any_opp",
                "/api/v1/reports/any_rep",
            ]
            for path in protected_gets:
                assert client.get(path).status_code == 401
                assert (
                    client.get(
                        path, headers={"Authorization": "Bearer invalid.jwt.token"}
                    ).status_code
                    == 401
                )

            assert (
                client.post(
                    "/api/v1/research",
                    json={
                        "product_category": "Coffee",
                        "target_city": "Jaipur",
                        "target_audience": "Students",
                    },
                ).status_code
                == 401
            )

            # Expired token must also be rejected with 401.
            expired_token = create_access_token(
                user_id="u1", email="u1@example.com", expires_minutes=-5
            )
            assert (
                client.get(
                    "/api/v1/history",
                    headers={"Authorization": f"Bearer {expired_token}"},
                ).status_code
                == 401
            )
    finally:
        app.dependency_overrides.clear()


def test_valid_authentication_and_cross_user_isolation() -> None:
    """Users can register/login and access only their own jobs, opportunities, and reports."""
    repo = InMemoryResearchRepository()
    orchestrator = ResearchOrchestrator(
        repository=repo,
        pipeline_steps=_build_sample_pipeline_steps(),
        scoring_config=ScoringConfig(min_required_dimensions=2),
        llm_config=LLMConfig(api_key=""),
    )
    app.dependency_overrides[get_repository] = lambda: repo
    app.dependency_overrides[get_orchestrator] = lambda: orchestrator
    app.dependency_overrides[get_research_rate_limiter] = lambda: SlidingWindowRateLimiter(
        max_requests=10, window_seconds=60
    )

    try:
        with TestClient(app) as client:
            user_a_id, headers_a = _register_and_get_headers(client, "alice@example.com")
            user_b_id, headers_b = _register_and_get_headers(client, "bob@example.com")

            # Verify login issues a valid token for Alice
            login_resp = client.post(
                "/api/v1/auth/login",
                json={"email": "alice@example.com", "password": "StrongPass123!"},
            )
            assert login_resp.status_code == 200
            me_resp = client.get("/api/v1/auth/me", headers=headers_a)
            assert me_resp.status_code == 200
            assert me_resp.json()["user_id"] == user_a_id

            # Alice creates a research job
            start_resp = client.post(
                "/api/v1/research",
                headers=headers_a,
                json={
                    "product_category": "Specialty Coffee",
                    "target_city": "Bengaluru",
                    "target_audience": "Remote workers",
                },
            )
            assert start_resp.status_code == 202
            research_id = start_resp.json()["research_id"]

            # Verify user_id persisted on job, opportunity, and report
            job_a = client.get(
                f"/api/v1/research/{research_id}/results", headers=headers_a
            ).json()
            assert job_a["user_id"] == user_a_id
            opp_id = job_a["opportunity_ids"][0]
            report_id = job_a["report_id"]

            opp_a = client.get(f"/api/v1/opportunities/{opp_id}", headers=headers_a)
            assert opp_a.status_code == 200
            assert opp_a.json()["user_id"] == user_a_id

            rep_a = client.get(f"/api/v1/reports/{report_id}", headers=headers_a)
            assert rep_a.status_code == 200
            assert rep_a.json()["user_id"] == user_a_id

            # Bob cannot access Alice's research, opportunities, or reports (403 Forbidden)
            assert client.get(f"/api/v1/research/{research_id}", headers=headers_b).status_code == 403
            assert (
                client.get(f"/api/v1/research/{research_id}/results", headers=headers_b).status_code
                == 403
            )
            assert (
                client.get(
                    f"/api/v1/opportunities?research_id={research_id}",
                    headers=headers_b,
                ).status_code
                == 403
            )
            assert client.get(f"/api/v1/opportunities/{opp_id}", headers=headers_b).status_code == 403
            assert client.get(f"/api/v1/reports/{report_id}", headers=headers_b).status_code == 403
            assert client.get(f"/api/v1/reports/{research_id}", headers=headers_b).status_code == 403

            # Bob's history & opportunities list are isolated and empty
            assert client.get("/api/v1/history", headers=headers_b).json()["items"] == []
            assert client.get("/api/v1/opportunities", headers=headers_b).json()["items"] == []
            assert len(client.get("/api/v1/history", headers=headers_a).json()["items"]) == 1
            assert user_b_id != user_a_id
    finally:
        app.dependency_overrides.clear()


def test_research_creation_rate_limiting_per_user() -> None:
    """Exceeding research creation limit returns 429 with Retry-After without blocking other users."""
    repo = InMemoryResearchRepository()
    orchestrator = ResearchOrchestrator(
        repository=repo,
        pipeline_steps=_build_sample_pipeline_steps(),
        llm_config=LLMConfig(api_key=""),
    )
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
    app.dependency_overrides[get_repository] = lambda: repo
    app.dependency_overrides[get_orchestrator] = lambda: orchestrator
    app.dependency_overrides[get_research_rate_limiter] = lambda: limiter

    try:
        with TestClient(app) as client:
            _, headers_a = _register_and_get_headers(client, "rate_a@example.com")
            _, headers_b = _register_and_get_headers(client, "rate_b@example.com")

            payload = {
                "product_category": "Matcha",
                "target_city": "Jaipur",
                "target_audience": "Students",
            }
            assert client.post("/api/v1/research", headers=headers_a, json=payload).status_code == 202
            assert client.post("/api/v1/research", headers=headers_a, json=payload).status_code == 202

            # 3rd request from User A within window is rate limited
            blocked = client.post("/api/v1/research", headers=headers_a, json=payload)
            assert blocked.status_code == 429
            assert "Retry-After" in blocked.headers

            # User B has an independent quota
            assert client.post("/api/v1/research", headers=headers_b, json=payload).status_code == 202
    finally:
        app.dependency_overrides.clear()


def test_missing_jwt_secret_fails_closed() -> None:
    """JWT helpers must fail closed (503) rather than using a hardcoded secret."""
    try:
        create_access_token(user_id="u1", email="u1@example.com", secret_key="")
        raise AssertionError("Expected HTTPException when secret_key is empty")
    except Exception as exc:  # noqa: BLE001
        assert getattr(exc, "status_code", None) == 503

    try:
        decode_access_token("a.b.c", secret_key="")
        raise AssertionError("Expected HTTPException when secret_key is empty")
    except Exception as exc:  # noqa: BLE001
        assert getattr(exc, "status_code", None) == 503
