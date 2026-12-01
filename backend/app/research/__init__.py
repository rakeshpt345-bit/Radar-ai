"""Research module boundary for Phase 2 orchestrator, Scrapingdog, and scoring.

Architecture:
Next.js -> FastAPI -> Research Orchestrator -> Scrapingdog APIs -> MongoDB
"""

from app.research.orchestrator import ResearchOrchestrator, build_initial_research_record

__all__ = ["ResearchOrchestrator", "build_initial_research_record"]
