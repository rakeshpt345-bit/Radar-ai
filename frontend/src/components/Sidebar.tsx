"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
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
      return "bg-emerald-400";
    case "processing":
    case "pending":
      return "bg-amber-400";
    case "failed":
      return "bg-rose-400";
    default:
      return "bg-slate-400";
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
  const isHome = pathname === "/";
  const isResults = pathname === "/results";

  const resultsBaseHref = activeResearchId
    ? `/results?id=${encodeURIComponent(activeResearchId)}`
    : "/results";

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Primary sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-800 bg-slate-950 text-slate-100 transition-all duration-200 lg:static ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${
          desktopOpen
            ? "w-72"
            : "w-72 lg:w-0 lg:overflow-hidden lg:border-r-0"
        }`}
      >
        <div className="flex h-16 w-72 shrink-0 items-center justify-between border-b border-slate-800 px-5">
          <Link
            href="/"
            onClick={onCloseMobile}
            className="flex items-center gap-2.5"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="4" />
                <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
              </svg>
            </div>
            <div>
              <span className="text-sm font-semibold tracking-wide text-white">
                RADAR AI
              </span>
              <p className="text-[11px] text-slate-400">
                Opportunity Intelligence
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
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

        <div className="w-72 flex-1 space-y-6 overflow-y-auto px-4 py-5">
          <div>
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Workspace
            </p>
            <nav className="mt-2.5 space-y-1" aria-label="Workspace pages">
              <Link
                href="/"
                onClick={onCloseMobile}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                  isHome
                    ? "bg-indigo-600/20 text-indigo-300"
                    : "text-slate-300 hover:bg-slate-900 hover:text-white"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
                <span>New Market Research</span>
              </Link>
              <Link
                href={resultsBaseHref}
                onClick={onCloseMobile}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                  isResults
                    ? "bg-indigo-600/20 text-indigo-300"
                    : "text-slate-300 hover:bg-slate-900 hover:text-white"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                <span>Research Results</span>
              </Link>
            </nav>
          </div>

          <div>
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Intelligence Sections
            </p>
            <nav className="mt-2.5 space-y-1" aria-label="Dashboard sections">
              {DASHBOARD_SECTIONS.map((section) => (
                <Link
                  key={section.id}
                  href={`${resultsBaseHref}#${section.id}`}
                  onClick={onCloseMobile}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-300 transition hover:bg-slate-900 hover:text-white"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
                  <span className="truncate">{section.title}</span>
                </Link>
              ))}
            </nav>
          </div>

          <div>
            <div className="flex items-center justify-between px-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Research History
              </p>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                {history.length}
              </span>
            </div>

            {historyLoading ? (
              <div className="mt-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-center text-xs text-slate-400">
                Loading history...
              </div>
            ) : historyError ? (
              <div className="mt-3 rounded-xl border border-rose-900/60 bg-rose-950/30 p-3 text-xs text-rose-300">
                {historyError}
              </div>
            ) : history.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-slate-800 bg-slate-900/50 p-4 text-center">
                <p className="text-xs font-medium text-slate-300">
                  No past research
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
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
                        className={`block rounded-lg border px-3 py-2 text-xs transition ${
                          isActive
                            ? "border-indigo-500/60 bg-indigo-600/20 text-white"
                            : "border-slate-800 bg-slate-900/60 text-slate-200 hover:border-slate-700 hover:bg-slate-900"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">
                            {item.product_category}
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] capitalize text-slate-400">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${statusDotColor(
                                item.status
                              )}`}
                            />
                            {item.status}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">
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

        <div className="w-72 border-t border-slate-800 px-4 py-3.5 text-[11px] text-slate-400">
          RADAR AI · Market Intelligence
        </div>
      </aside>
    </>
  );
}
