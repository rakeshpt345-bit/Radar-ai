"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { RadarLogoMark } from "@/components/LandingPage";
import type { ResearchHistoryItem } from "@/lib/api";

export interface DashboardSectionMeta {
  id: string;
  title: string;
}

export const DASHBOARD_SECTIONS: DashboardSectionMeta[] = [
  { id: "research-overview", title: "Research Overview" },
  { id: "demand-intelligence", title: "Demand Intelligence" },
  { id: "competitor-intelligence", title: "Competitor Intelligence" },
  { id: "product-intelligence", title: "Product Intelligence" },
  { id: "customer-intelligence", title: "Customer Intelligence" },
  { id: "opportunity-engine", title: "Opportunity Engine" },
  { id: "ai-research-report", title: "AI Research Report" },
];

interface SidebarProps {
  history: ResearchHistoryItem[];
  historyLoading: boolean;
  historyError: string | null;
  desktopOpen: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function statusDotColor(status: string): string {
  switch (status) {
    case "completed":
      return "bg-[#08482D]";
    case "processing":
    case "pending":
      return "bg-amber-500";
    case "failed":
      return "bg-rose-600";
    default:
      return "bg-[#5E5E61]";
  }
}

export function Sidebar({
  history,
  historyLoading,
  historyError,
  desktopOpen,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeResearchId = searchParams.get("id");
  const isLanding = pathname === "/";
  const isResearch = pathname === "/research";
  const isResults = pathname === "/results";

  const resultsBaseHref = activeResearchId
    ? `/results?id=${encodeURIComponent(activeResearchId)}`
    : "/results";

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#101410]/35 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Primary sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#08482D]/12 bg-[#FAFDF6] text-[#101410] transition-all duration-200 lg:static lg:h-screen lg:shrink-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${
          desktopOpen
            ? "w-72"
            : "w-72 lg:w-0 lg:overflow-hidden lg:border-r-0"
        }`}
      >
        <div className="flex h-16 w-72 shrink-0 items-center justify-between border-b border-[#08482D]/12 px-5">
          <Link
            href="/"
            onClick={onCloseMobile}
            className="flex items-center gap-2.5"
          >
            <RadarLogoMark className="h-6 w-6 shrink-0" />
            <div>
              <span className="font-display text-base font-bold tracking-tight text-[#101410]">
                RADAR AI
              </span>
              <p className="text-[11px] text-[#5E5E61]">
                Opportunity Intelligence
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-full p-1.5 text-[#5E5E61] hover:bg-[#DAE7C7]/60 hover:text-[#08482D] lg:hidden"
            aria-label="Close navigation"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-5 w-5"
            >
              <path d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="w-72 min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5">
          <div>
            <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#5E5E61]">
              Workspace
            </p>
            <nav className="mt-2.5 space-y-1" aria-label="Workspace pages">
              <Link
                href="/"
                onClick={onCloseMobile}
                className={`flex items-center gap-2.5 rounded-full px-3.5 py-2 text-sm font-medium transition ${
                  isLanding
                    ? "bg-[#08482D] text-white"
                    : "text-[#101410] hover:bg-[#DAE7C7]/60 hover:text-[#08482D]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isLanding ? "bg-[#DAE7C7]" : "bg-[#08482D]/50"
                  }`}
                />
                <span>Landing Overview</span>
              </Link>
              <Link
                href="/research"
                onClick={onCloseMobile}
                className={`flex items-center gap-2.5 rounded-full px-3.5 py-2 text-sm font-medium transition ${
                  isResearch
                    ? "bg-[#08482D] text-white"
                    : "text-[#101410] hover:bg-[#DAE7C7]/60 hover:text-[#08482D]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isResearch ? "bg-[#DAE7C7]" : "bg-[#08482D]"
                  }`}
                />
                <span>New Market Research</span>
              </Link>
              <Link
                href={resultsBaseHref}
                onClick={onCloseMobile}
                className={`flex items-center gap-2.5 rounded-full px-3.5 py-2 text-sm font-medium transition ${
                  isResults
                    ? "bg-[#08482D] text-white"
                    : "text-[#101410] hover:bg-[#DAE7C7]/60 hover:text-[#08482D]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isResults ? "bg-[#DAE7C7]" : "bg-[#5E5E61]/60"
                  }`}
                />
                <span>Research Results</span>
              </Link>
            </nav>
          </div>

          <div>
            <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#5E5E61]">
              Intelligence Sections
            </p>
            <nav className="mt-2.5 space-y-1" aria-label="Dashboard sections">
              {DASHBOARD_SECTIONS.map((section) => (
                <Link
                  key={section.id}
                  href={`${resultsBaseHref}#${section.id}`}
                  onClick={onCloseMobile}
                  className="flex items-center gap-2.5 rounded-full px-3.5 py-2 text-sm text-[#5E5E61] transition hover:bg-[#DAE7C7]/50 hover:text-[#08482D]"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[#08482D]/60" />
                  <span className="truncate">{section.title}</span>
                </Link>
              ))}
            </nav>
          </div>

          <div>
            <div className="flex items-center justify-between px-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E5E61]">
                Research History
              </p>
              <span className="rounded-full bg-[#DAE7C7] px-2.5 py-0.5 text-[10px] font-semibold text-[#08482D]">
                {history.length}
              </span>
            </div>

            {historyLoading ? (
              <div className="mt-3 rounded-2xl border border-[#08482D]/12 bg-white p-4 text-center text-xs text-[#5E5E61]">
                Loading history...
              </div>
            ) : historyError ? (
              <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {historyError}
              </div>
            ) : history.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-[#08482D]/25 bg-white/70 p-4 text-center">
                <p className="text-xs font-medium text-[#101410]">
                  No past research
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#5E5E61]">
                  Your city and category investigations will appear here once
                  started.
                </p>
              </div>
            ) : (
              <ul className="mt-2.5 space-y-1.5">
                {history.map((item) => {
                  const isActive = activeResearchId === item.research_id;
                  return (
                    <li key={item.research_id}>
                      <Link
                        href={`/results?id=${encodeURIComponent(
                          item.research_id
                        )}`}
                        onClick={onCloseMobile}
                        className={`block rounded-2xl border px-3.5 py-2.5 text-xs transition ${
                          isActive
                            ? "border-[#08482D] bg-[#DAE7C7]/75 text-[#101410] shadow-xs"
                            : "border-[#08482D]/10 bg-white text-[#101410] hover:border-[#08482D]/30 hover:bg-[#FAFDF6]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold">
                            {item.product_category}
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] capitalize text-[#5E5E61]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${statusDotColor(
                                item.status
                              )}`}
                            />
                            {item.status}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-[#5E5E61]">
                          {item.target_city} · {item.target_audience}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="w-72 shrink-0 border-t border-[#08482D]/12 px-5 py-3.5 text-[11px] text-[#5E5E61]">
          RADAR AI · Hyperlocal Market Intelligence
        </div>
      </aside>
    </>
  );
}
