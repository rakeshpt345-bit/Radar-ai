"""Competitor Discovery module (Scrapingdog Google Search · P0)."""

from __future__ import annotations

from app.research.integrations.google_search import fetch_google_search_data
from app.research.modules.base import IntegrationFetcher, run_research_module
from app.research.schemas import ModuleResult, ResearchScope


def run_competitor_discovery(
    scope: ResearchScope,
    fetcher: IntegrationFetcher = fetch_google_search_data,
) -> ModuleResult:
    """Collect and normalize online competitor discovery signals."""
    return run_research_module(
        module="competitor_discovery",
        source="scrapingdog_google_search",
        priority="P0",
        fetcher=fetcher,
        scope=scope,
    )
