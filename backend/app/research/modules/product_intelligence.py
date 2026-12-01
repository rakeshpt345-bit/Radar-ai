"""Product Intelligence module (Scrapingdog Blinkit Search · P0)."""

from __future__ import annotations

from app.research.integrations.blinkit_search import fetch_blinkit_search_data
from app.research.modules.base import IntegrationFetcher, run_research_module
from app.research.schemas import ModuleResult, ResearchScope


def run_product_intelligence(
    scope: ResearchScope,
    fetcher: IntegrationFetcher = fetch_blinkit_search_data,
) -> ModuleResult:
    """Collect and normalize primary quick-commerce product listings."""
    return run_research_module(
        module="product_intelligence",
        source="scrapingdog_blinkit_search",
        priority="P0",
        fetcher=fetcher,
        scope=scope,
    )
