"""Demand Analysis module (Scrapingdog Google Trends · P0)."""

from __future__ import annotations

from app.research.integrations.google_trends import fetch_google_trends_data
from app.research.modules.base import IntegrationFetcher, run_research_module
from app.research.schemas import ModuleResult, ResearchScope


def run_demand_analysis(
    scope: ResearchScope,
    fetcher: IntegrationFetcher = fetch_google_trends_data,
) -> ModuleResult:
    """Collect and normalize demand signals for the target category and city."""
    return run_research_module(
        module="demand_analysis",
        source="scrapingdog_google_trends",
        priority="P0",
        fetcher=fetcher,
        scope=scope,
    )
