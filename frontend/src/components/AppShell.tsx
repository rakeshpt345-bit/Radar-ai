"use client";

import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { AuthCard } from "@/components/AuthCard";
import { Sidebar } from "@/components/Sidebar";
import {
  API_BASE_URL,
  ApiError,
  clearStoredToken,
  fetchCurrentUser,
  fetchHealth,
  fetchResearchHistory,
  getStoredToken,
  type AuthUser,
  type HealthResponse,
  type ResearchHistoryItem,
} from "@/lib/api";

export const HISTORY_REFRESH_EVENT = "radar:history-refresh";

export function triggerHistoryRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(HISTORY_REFRESH_EVENT));
  }
}

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [history, setHistory] = useState<ResearchHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!getStoredToken()) {
      setHistory([]);
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    try {
      const historyData = await fetchResearchHistory();
      setHistory(historyData.items);
      setHistoryError(null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearStoredToken();
        setUser(null);
        setHistory([]);
      } else {
        setHistoryError(
          error instanceof Error
            ? error.message
            : "Unable to load research history."
        );
      }
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function loadInitialState() {
      try {
        const healthData = await fetchHealth();
        if (!active) return;
        setHealth(healthData);
        setHealthError(null);
      } catch (error) {
        if (!active) return;
        setHealthError(
          error instanceof Error
            ? error.message
            : "Unable to reach FastAPI backend"
        );
      }

      if (getStoredToken()) {
        try {
          const me = await fetchCurrentUser();
          if (!active) return;
          setUser(me);
          await loadHistory();
        } catch {
          if (!active) return;
          clearStoredToken();
          setUser(null);
        }
      }
      if (active) setAuthChecked(true);
    }

    void loadInitialState();

    const handleRefresh = () => {
      void loadHistory();
    };
    window.addEventListener(HISTORY_REFRESH_EVENT, handleRefresh);

    return () => {
      active = false;
      window.removeEventListener(HISTORY_REFRESH_EVENT, handleRefresh);
    };
  }, [loadHistory]);

  function handleAuthenticated(authenticatedUser: AuthUser) {
    setUser(authenticatedUser);
    setAuthChecked(true);
    void loadHistory();
  }

  function handleLogout() {
    clearStoredToken();
    setUser(null);
    setHistory([]);
    setHistoryError(null);
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Suspense fallback={<div className="hidden w-72 bg-slate-950 lg:block" />}>
        <Sidebar
          history={history}
          historyLoading={historyLoading}
          historyError={historyError}
          desktopOpen={desktopSidebarOpen}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
      </Suspense>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen((prev) => !prev)}
                className="inline-flex rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 lg:hidden"
                aria-label="Toggle sidebar"
                aria-expanded={mobileSidebarOpen}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-5 w-5"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>

              <button
                type="button"
                onClick={() => setDesktopSidebarOpen((prev) => !prev)}
                className="hidden rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 lg:inline-flex"
                aria-label={
                  desktopSidebarOpen ? "Collapse sidebar" : "Expand sidebar"
                }
                aria-expanded={desktopSidebarOpen}
                title={
                  desktopSidebarOpen ? "Collapse sidebar" : "Expand sidebar"
                }
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-5 w-5"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M9 4v16" />
                </svg>
              </button>

              <div>
                <h1 className="text-sm font-semibold text-slate-900 sm:text-base">
                  Market Research &amp; Product Opportunity Intelligence
                </h1>
                <p className="hidden text-xs text-slate-500 sm:block">
                  City-level demand, competitor, product, and customer analysis
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {user && (
                <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-slate-700 sm:inline-flex">
                  <span className="max-w-36 truncate font-medium">
                    {user.email}
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    Sign out
                  </button>
                </div>
              )}

              {health ? (
                <div
                  className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-800"
                  title={`Backend: ${API_BASE_URL} | MongoDB: ${health.database.status}`}
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>API Connected</span>
                  <span className="hidden text-emerald-700/80 sm:inline">
                    · DB {health.database.status}
                  </span>
                </div>
              ) : healthError ? (
                <div
                  className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-medium text-amber-800"
                  title={`${API_BASE_URL}: ${healthError}`}
                >
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <span>Backend Offline</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 font-medium text-slate-600">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  <span>Checking API...</span>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {!authChecked ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Verifying workspace session...
            </div>
          ) : user ? (
            children
          ) : (
            <AuthCard onAuthenticated={handleAuthenticated} />
          )}
        </main>
      </div>
    </div>
  );
}
