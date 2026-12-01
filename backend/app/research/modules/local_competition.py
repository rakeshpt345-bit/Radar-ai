"""Local Competition module (Scrapingdog Google Maps · P1)."""

from __future__ import annotations

from app.research.integrations.google_maps import fetch_google_maps_data
from app.research.modules.base import IntegrationFetcher, run_research_module
from app.research.schemas import ModuleResult, ResearchScope


def run_local_competition(
    scope: ResearchScope,
    fetcher: IntegrationFetcher = fetch_google_maps_data,
) -> ModuleResult:
    """Collect and normalize city-level local business competition signals."""
    return run_research_module(
        module="local_competition",
        source="scrapingdog_google_maps",
        priority="P1",
        fetcher=fetcher,
        scope=scope,
    )
