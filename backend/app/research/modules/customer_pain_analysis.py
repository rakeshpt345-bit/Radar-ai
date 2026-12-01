"""Customer Pain Analysis module (Scrapingdog Google Maps Reviews · P1)."""

from __future__ import annotations

from app.research.integrations.google_maps_reviews import (
    fetch_google_maps_reviews_data,
)
from app.research.modules.base import IntegrationFetcher, run_research_module
from app.research.schemas import ModuleResult, ResearchScope


def run_customer_pain_analysis(
    scope: ResearchScope,
    fetcher: IntegrationFetcher = fetch_google_maps_reviews_data,
) -> ModuleResult:
    """Collect and normalize customer review and pain point signals."""
    return run_research_module(
        module="customer_pain_analysis",
        source="scrapingdog_google_maps_reviews",
        priority="P1",
        fetcher=fetcher,
        scope=scope,
    )
