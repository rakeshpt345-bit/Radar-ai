"""Evidence-grounded LLM research report synthesis for RADAR AI."""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass
from typing import Any, Callable, Optional
from urllib import error as urllib_error
from urllib import request as urllib_request
from uuid import uuid4

from app.core.config import settings
from app.db.repository import utc_now_iso
from app.research.normalizer import classify_review_rating

REPORT_SECTIONS: tuple[tuple[str, str], ...] = (
    ("market_overview", "Market Overview"),
    ("demand_analysis", "Demand Analysis"),
    ("competitor_analysis", "Competitor Analysis"),
    ("product_analysis", "Product Analysis"),
    ("customer_pain_points", "Customer Pain Points"),
    ("identified_market_gaps", "Identified Market Gaps"),
    ("business_opportunities", "Business Opportunities"),
    ("final_recommendations", "Final Recommendations"),
)

SECTION_MODULE_MAP: dict[str, tuple[str, ...]] = {
    "market_overview": (
        "demand_analysis",
        "competitor_discovery",
        "product_intelligence",
        "local_competition",
        "customer_pain_analysis",
        "cross_platform_intelligence",
    ),
    "demand_analysis": ("demand_analysis",),
    "competitor_analysis": ("competitor_discovery", "local_competition"),
    "product_analysis": ("product_intelligence", "cross_platform_intelligence"),
    "customer_pain_points": ("customer_pain_analysis",),
    "identified_market_gaps": (
        "competitor_discovery",
        "product_intelligence",
        "local_competition",
        "customer_pain_analysis",
        "cross_platform_intelligence",
    ),
    "business_opportunities": (
        "demand_analysis",
        "competitor_discovery",
        "product_intelligence",
        "local_competition",
        "customer_pain_analysis",
        "cross_platform_intelligence",
    ),
    "final_recommendations": (
        "demand_analysis",
        "competitor_discovery",
        "product_intelligence",
        "local_competition",
        "customer_pain_analysis",
        "cross_platform_intelligence",
    ),
}

SYSTEM_PROMPT = """You are RADAR AI, an evidence-strict market research analyst.
You receive validated, structured research evidence collected for a product category, target city, and target audience.

STRICT GROUNDING RULES:
1. Rely ONLY on the provided JSON research evidence.
2. NEVER invent or extrapolate market statistics, product prices, competitor names, customer reviews, ratings, or unsupported market trends.
3. If data for any section is missing, unconfigured, or unavailable, explicitly state that the data is unavailable and identify which research module lacked data.
4. Every recommendation must reference concrete facts present in the evidence (or clearly state that recommendations cannot be finalized until data sources are configured/collected).
5. Respond ONLY with a valid JSON object matching the required schema."""


@dataclass(frozen=True)
class LLMConfig:
    """Configuration for LLM provider selection and request execution."""

    provider: str = settings.llm_provider
    api_key: str = settings.llm_api_key
    model: str = settings.llm_model
    base_url: str = settings.llm_base_url
    timeout_seconds: int = settings.llm_timeout_seconds

    def resolved_model(self) -> str:
        if self.model:
            return self.model
        if self.provider == "gemini":
            return "gemini-3.5-flash-lite"
        return "gpt-4o-mini"


LLMCaller = Callable[[str, str, LLMConfig], str]


def _truncate_evidence(value: Any, max_items: int = 12, depth: int = 0) -> Any:
    """Bound payload size sent to the LLM while preserving representative evidence."""
    if depth > 4:
        return "[truncated]"
    if isinstance(value, list):
        truncated = [
            _truncate_evidence(item, max_items=max_items, depth=depth + 1)
            for item in value[:max_items]
        ]
        if len(value) > max_items:
            truncated.append(f"... ({len(value) - max_items} additional items omitted)")
        return truncated
    if isinstance(value, dict):
        return {
            str(k): _truncate_evidence(v, max_items=max_items, depth=depth + 1)
            for k, v in list(value.items())[:25]
        }
    if isinstance(value, str) and len(value) > 400:
        return value[:400] + "..."
    return value


def _prepare_customer_pain_evidence(payload: dict[str, Any]) -> dict[str, Any]:
    """Filter review evidence so only <3-star (<=2.5) reviews are passed as pain points."""
    items = payload.get("items")
    if not isinstance(items, list):
        return _truncate_evidence(payload)

    pain_point_reviews: list[dict[str, Any]] = []
    neutral_reviews: list[dict[str, Any]] = []
    positive_reviews_count = 0

    for item in items:
        if not isinstance(item, dict):
            continue
        sentiment = item.get("sentiment") or classify_review_rating(item.get("rating"))
        if sentiment == "negative":
            pain_point_reviews.append(
                {
                    "place_title": item.get("place_title"),
                    "rating": item.get("rating"),
                    "sentiment": "negative",
                    "snippet": item.get("snippet"),
                    "date": item.get("date"),
                }
            )
        elif sentiment == "neutral":
            neutral_reviews.append(
                {
                    "place_title": item.get("place_title"),
                    "rating": item.get("rating"),
                    "sentiment": "neutral",
                    "snippet": item.get("snippet"),
                    "date": item.get("date"),
                }
            )
        elif sentiment == "positive":
            positive_reviews_count += 1

    return {
        "places_sampled": payload.get("places_sampled"),
        "negative_sentiment_ratio": payload.get("negative_sentiment_ratio"),
        "sentiment_breakdown": payload.get("sentiment_breakdown"),
        "pain_point_reviews": _truncate_evidence(pain_point_reviews),
        "neutral_reviews": _truncate_evidence(neutral_reviews, max_items=6),
        "positive_reviews_count": positive_reviews_count,
    }


def build_llm_evidence_payload(research_job: dict[str, Any]) -> dict[str, Any]:
    """Assemble validated research evidence from a MongoDB research_job record."""
    normalized_modules = (research_job.get("normalized_data") or {}).get("modules", {})
    evidence_modules: dict[str, Any] = {}

    for mod_name, mod_info in normalized_modules.items():
        raw_payload = (mod_info.get("normalized_data") or {}).get("payload")
        if mod_info.get("data_available") and isinstance(raw_payload, dict):
            evidence = (
                _prepare_customer_pain_evidence(raw_payload)
                if mod_name == "customer_pain_analysis"
                else _truncate_evidence(raw_payload)
            )
        else:
            evidence = None

        evidence_modules[mod_name] = {
            "source": mod_info.get("source"),
            "status": mod_info.get("status"),
            "data_available": bool(mod_info.get("data_available")),
            "record_count": mod_info.get("record_count", 0),
            "error": mod_info.get("error"),
            "evidence": evidence,
        }

    return {
        "research_id": research_job.get("research_id"),
        "scope": research_job.get("input", {}),
        "modules_status": research_job.get("modules_status", {}),
        "metrics": research_job.get("metrics", {}),
        "opportunity_scoring": research_job.get("opportunity_scoring"),
        "modules_evidence": evidence_modules,
    }


def _build_user_prompt(evidence: dict[str, Any]) -> str:
    """Build the structured prompt requesting the 8-section JSON research report."""
    schema_hint = {
        "executive_summary": "Concise 2-4 sentence grounded summary of findings and data availability.",
        "sections": {
            key: {
                "summary": "Evidence-backed narrative or explicit statement of unavailable data.",
                "key_points": ["Bullet points strictly citing observed evidence or gaps."],
            }
            for key, _ in REPORT_SECTIONS
        },
    }
    return (
        "Analyze the following validated RADAR AI research evidence and generate a structured "
        "8-section report.\n\n"
        f"REQUIRED OUTPUT JSON SCHEMA:\n{json.dumps(schema_hint, indent=2)}\n\n"
        f"RESEARCH EVIDENCE:\n{json.dumps(evidence, indent=2, default=str)}"
    )


def _strip_code_fences(raw_text: str) -> str:
    text = raw_text.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    return text


def call_llm_api(system_prompt: str, user_prompt: str, config: LLMConfig) -> str:
    """Call OpenAI-compatible or Gemini REST API using Python stdlib urllib."""
    if not config.api_key:
        raise ValueError("LLM_API_KEY is not configured.")

    model = config.resolved_model()

    if config.provider == "gemini":
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent?key={config.api_key}"
        )
        body = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json",
            },
        }
        headers = {"Content-Type": "application/json"}
    else:
        base_url = config.base_url.rstrip("/")
        url = f"{base_url}/chat/completions"
        body = {
            "model": model,
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {config.api_key}",
        }

    raw: Optional[str] = None
    for attempt in range(3):
        req = urllib_request.Request(
            url,
            data=json.dumps(body).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib_request.urlopen(req, timeout=config.timeout_seconds) as resp:
                raw = resp.read().decode("utf-8")
            break
        except urllib_error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:300]
            if exc.code in (429, 503) and attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise RuntimeError(f"LLM API HTTP {exc.code}: {detail}") from exc
        except urllib_error.URLError as exc:
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise RuntimeError(f"LLM API network error: {exc.reason}") from exc

    if raw is None:
        raise RuntimeError("LLM API request failed after retries.")

    parsed = json.loads(raw)
    if config.provider == "gemini":
        candidates = parsed.get("candidates") or []
        if not candidates:
            raise RuntimeError("Gemini API returned no candidates.")
        parts = (candidates[0].get("content") or {}).get("parts") or []
        text = "".join(part.get("text", "") for part in parts).strip()
        if not text:
            raise RuntimeError("Gemini API returned empty content.")
        return text

    choices = parsed.get("choices") or []
    if not choices:
        raise RuntimeError("LLM API returned no choices.")
    content = (choices[0].get("message") or {}).get("content")
    if not isinstance(content, str) or not content.strip():
        raise RuntimeError("LLM API returned empty message content.")
    return content


def _module_availability_for_section(
    section_key: str, research_job: dict[str, Any]
) -> tuple[bool, Optional[str]]:
    """Determine whether supporting evidence exists for a report section."""
    normalized_modules = (research_job.get("normalized_data") or {}).get("modules", {})
    relevant = SECTION_MODULE_MAP.get(section_key, ())

    available = [
        name
        for name in relevant
        if (normalized_modules.get(name) or {}).get("data_available")
    ]
    if available:
        return True, None

    statuses = []
    for name in relevant:
        mod_status = (normalized_modules.get(name) or {}).get("status", "unavailable")
        statuses.append(f"{name}: {mod_status}")
    reason = (
        "No validated source data was collected for this section "
        f"({', '.join(statuses)})."
    )
    return False, reason


def _build_evidence_fallback_sections(
    research_job: dict[str, Any],
) -> dict[str, dict[str, Any]]:
    """Construct honest, non-fabricated 8-section fallback using only stored metrics."""
    scope = research_job.get("input", {})
    metrics = research_job.get("metrics") or {}
    scoring = research_job.get("opportunity_scoring") or {}
    sufficiency = metrics.get("data_sufficiency") or {}
    modules_with_data = sufficiency.get("modules_with_data", 0)
    total_modules = sufficiency.get("total_modules", 6)

    sections: dict[str, dict[str, Any]] = {}
    for key, title in REPORT_SECTIONS:
        data_available, unavailable_reason = _module_availability_for_section(
            key, research_job
        )
        points: list[str] = []

        if key == "market_overview":
            summary = (
                f"Scope covers {scope.get('product_category', 'N/A')} in "
                f"{scope.get('target_city', 'N/A')} for {scope.get('target_audience', 'N/A')}. "
                f"{modules_with_data} of {total_modules} research modules returned validated data."
            )
            points.append(
                f"Data sufficiency: {modules_with_data}/{total_modules} modules available."
            )
            if scoring.get("overall_score") is not None:
                points.append(
                    f"Calculated opportunity score: {scoring['overall_score']}/100 ({scoring.get('tier')})."
                )
        elif key == "demand_analysis":
            dm = metrics.get("demand_metrics") or {}
            if dm.get("available"):
                summary = (
                    f"Validated demand signals collected ({dm.get('record_count', 0)} records"
                    + (
                        f", interest index {dm['interest_index']}"
                        if dm.get("interest_index") is not None
                        else ""
                    )
                    + ")."
                )
            else:
                summary = "Demand data is currently unavailable because Google Trends integration is not configured or returned no data."
        elif key == "competitor_analysis":
            cm = metrics.get("competition_metrics") or {}
            if cm.get("available"):
                summary = (
                    f"Observed {cm.get('online_competitor_count') or 0} online competitors and "
                    f"{cm.get('local_competitor_count') or 0} local competitors."
                )
            else:
                summary = "Competitor data is currently unavailable because Google Search and Google Maps integrations returned no data."
        elif key == "product_analysis":
            pm = metrics.get("product_metrics") or {}
            if pm.get("available"):
                summary = (
                    f"Observed {pm.get('primary_platform_product_count') or 0} Blinkit listings and "
                    f"{pm.get('cross_platform_product_count') or 0} Instamart listings."
                )
            else:
                summary = "Product catalog data is currently unavailable because Blinkit and Instamart integrations returned no data."
        elif key == "customer_pain_points":
            cp = metrics.get("customer_pain_metrics") or {}
            if cp.get("available"):
                summary = f"Analyzed {cp.get('review_count') or 0} validated customer reviews."
            else:
                summary = "Customer review data is currently unavailable because Google Maps Reviews returned no data."
        elif key == "business_opportunities":
            if scoring.get("status") == "scored":
                summary = scoring.get(
                    "explanation",
                    "Opportunity metrics were computed from available research dimensions.",
                )
            else:
                summary = scoring.get(
                    "explanation",
                    "Insufficient validated evidence to score business opportunities.",
                )
        else:
            if data_available:
                summary = "Validated module evidence is available in the dashboard; enable LLM synthesis for narrative insights."
            else:
                summary = (
                    "Data is unavailable to synthesize this section without fabricating findings."
                )

        if not data_available and unavailable_reason:
            points.append(unavailable_reason)

        sections[key] = {
            "title": title,
            "summary": summary,
            "key_points": points,
            "data_available": data_available,
            "unavailable_reason": unavailable_reason,
        }

    return sections


def _build_verified_metrics_snapshot(research_job: dict[str, Any]) -> dict[str, Any]:
    """Extract deterministic headline metrics for report grounding & consistency checks."""
    metrics = research_job.get("metrics") or {}
    scoring = research_job.get("opportunity_scoring") or {}
    sufficiency = metrics.get("data_sufficiency") or {}
    demand = metrics.get("demand_metrics") or {}
    comp = metrics.get("competition_metrics") or {}
    prod = metrics.get("product_metrics") or {}
    pain = metrics.get("customer_pain_metrics") or {}

    return {
        "overall_score": scoring.get("overall_score"),
        "tier": scoring.get("tier"),
        "confidence": scoring.get("confidence"),
        "modules_with_data": sufficiency.get("modules_with_data"),
        "total_modules": sufficiency.get("total_modules"),
        "demand_interest_index": demand.get("interest_index"),
        "demand_is_estimated_proxy": demand.get("is_estimated_proxy"),
        "online_competitor_count": comp.get("online_competitor_count"),
        "local_competitor_count": comp.get("local_competitor_count"),
        "average_local_rating": comp.get("average_local_rating"),
        "primary_platform_product_count": prod.get("primary_platform_product_count"),
        "cross_platform_product_count": prod.get("cross_platform_product_count"),
        "average_price_inr": prod.get("average_price"),
        "review_count": pain.get("review_count"),
        "negative_reviews": pain.get("negative_reviews"),
        "neutral_reviews": pain.get("neutral_reviews"),
        "negative_sentiment_ratio": pain.get("negative_sentiment_ratio"),
    }


def validate_report_grounding(
    *,
    sections: dict[str, dict[str, Any]],
    executive_summary: str,
    verified_metrics: dict[str, Any],
) -> list[str]:
    """Post-process LLM output to flag numeric contradictions against deterministic metrics."""
    warnings: list[str] = []
    combined_text = " ".join(
        [executive_summary]
        + [
            f"{sec.get('summary', '')} {' '.join(sec.get('key_points', []))}"
            for sec in sections.values()
        ]
    )

    expected_score = verified_metrics.get("overall_score")
    score_mentions = re.findall(
        r"(\d+(?:\.\d+)?)\s*/\s*100",
        combined_text,
    )
    if expected_score is None and score_mentions:
        warnings.append(
            f"LLM cited score(s) {score_mentions} while deterministic overall_score is None."
        )
    elif expected_score is not None:
        for raw_num in score_mentions:
            val = float(raw_num)
            if abs(val - float(expected_score)) > 0.5 and all(
                abs(val - float(d)) > 0.5
                for d in [verified_metrics.get("demand_interest_index")]
                if d is not None
            ):
                # Allow 100/100 scale references, flag mismatched overall score mentions
                if val != 100.0:
                    warnings.append(
                        f"Score mention {val}/100 differs from verified overall_score {expected_score}/100."
                    )
                    break

    return warnings


def generate_research_report(
    research_job: dict[str, Any],
    *,
    report_id: Optional[str] = None,
    llm_config: Optional[LLMConfig] = None,
    llm_caller: Optional[LLMCaller] = None,
) -> dict[str, Any]:
    """Generate and validate the 8-section AI research report from collected evidence."""
    cfg = llm_config or LLMConfig()
    caller = llm_caller or call_llm_api
    resolved_report_id = report_id or research_job.get("report_id") or uuid4().hex
    now = utc_now_iso()
    scope = research_job.get("input", {})
    metrics = research_job.get("metrics") or {}
    scoring = research_job.get("opportunity_scoring") or {}
    sufficiency = metrics.get("data_sufficiency") or {}
    opportunity_ids = list(research_job.get("opportunity_ids") or [])

    fallback_sections = _build_evidence_fallback_sections(research_job)
    verified_metrics = _build_verified_metrics_snapshot(research_job)

    base_report = {
        "report_id": resolved_report_id,
        "research_id": research_job["research_id"],
        "user_id": research_job.get("user_id"),
        "input": scope,
        "data_sufficiency": sufficiency,
        "opportunity_scoring_status": scoring.get("status"),
        "opportunity_ids": opportunity_ids,
        "verified_metrics": verified_metrics,
        "grounding_warnings": [],
        "created_at": now,
        "updated_at": now,
    }

    if not cfg.api_key and llm_caller is None:
        return {
            **base_report,
            "status": "llm_not_configured",
            "llm_generated": False,
            "llm_provider": cfg.provider,
            "llm_model": cfg.resolved_model(),
            "executive_summary": (
                "AI narrative synthesis was skipped because LLM_API_KEY is not configured. "
                "The sections below reflect only verified collection status and metrics."
            ),
            "sections": fallback_sections,
            "error": None,
            "message": (
                "LLM_API_KEY is not configured. Configure LLM_API_KEY to enable "
                "AI-synthesized research reports."
            ),
        }

    evidence = build_llm_evidence_payload(research_job)
    user_prompt = _build_user_prompt(evidence)

    try:
        raw_response = caller(SYSTEM_PROMPT, user_prompt, cfg)
        parsed = json.loads(_strip_code_fences(raw_response))
        if not isinstance(parsed, dict):
            raise ValueError("LLM response JSON root must be an object.")

        raw_sections = parsed.get("sections")
        if not isinstance(raw_sections, dict):
            raise ValueError("LLM response must contain a 'sections' object.")

        validated_sections: dict[str, dict[str, Any]] = {}
        for key, title in REPORT_SECTIONS:
            fallback_sec = fallback_sections[key]
            candidate = raw_sections.get(key)
            if isinstance(candidate, dict):
                summary = str(candidate.get("summary") or "").strip()
                raw_points = candidate.get("key_points")
                points = (
                    [str(p).strip() for p in raw_points if str(p).strip()]
                    if isinstance(raw_points, list)
                    else []
                )
                validated_sections[key] = {
                    "title": title,
                    "summary": summary or fallback_sec["summary"],
                    "key_points": points or fallback_sec["key_points"],
                    "data_available": fallback_sec["data_available"],
                    "unavailable_reason": fallback_sec["unavailable_reason"],
                }
            else:
                validated_sections[key] = fallback_sec

        executive_summary = str(parsed.get("executive_summary") or "").strip()
        if not executive_summary:
            executive_summary = validated_sections["market_overview"]["summary"]

        grounding_warnings = validate_report_grounding(
            sections=validated_sections,
            executive_summary=executive_summary,
            verified_metrics=verified_metrics,
        )

        return {
            **base_report,
            "status": "completed",
            "llm_generated": True,
            "llm_provider": cfg.provider,
            "llm_model": cfg.resolved_model(),
            "executive_summary": executive_summary,
            "sections": validated_sections,
            "grounding_warnings": grounding_warnings,
            "error": None,
            "message": "AI research report generated from validated evidence.",
        }
    except Exception as exc:  # noqa: BLE001 - preserve research results on LLM failure
        return {
            **base_report,
            "status": "llm_failed",
            "llm_generated": False,
            "llm_provider": cfg.provider,
            "llm_model": cfg.resolved_model(),
            "executive_summary": (
                "AI narrative synthesis failed. Collected evidence and calculated "
                "metrics remain available below without fabricated claims."
            ),
            "sections": fallback_sections,
            "error": str(exc),
            "message": f"LLM report generation failed: {exc}",
        }
