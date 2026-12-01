"""Cross-platform Intelligence module (Scrapingdog Instamart · P2)."""

from __future__ import annotations

from app.research.integrations.instamart import fetch_instamart_data
from app.research.modules.base import IntegrationFetcher, run_research_module
from app.research.schemas import ModuleResult, ResearchScope


def run_cross_platform_intelligence(
    scope: ResearchScope,
    fetcher: IntegrationFetcher = fetch_instamart_data,
) -> ModuleResult:
    """Collect and normalize cross-platform product availability signals."""
    return run_research_module(
        module="cross_platform_intelligence",
        source="scrapingdog_instamart",
        priority="P2",
        fetcher=fetcher,
        scope=scope,
    )
