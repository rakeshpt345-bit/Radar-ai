"use client";

import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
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

function AuthGate({
  onAuthenticated,
}: {
  onAuthenticated: (user: AuthUser) => void;
}) {
  const searchParams = useSearchParams();
  const initialMode =
    searchParams.get("auth") === "register" ? "register" : "login";
  return <AuthCard onAuthenticated={onAuthenticated} initialMode={initialMode} />;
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

  const checkHealth = useCallback(async (): Promise<boolean> => {
    try {
      const healthData = await fetchHealth();
      setHealth(healthData);
      setHealthError(null);
      return true;
    } catch (error) {
      setHealth(null);
      setHealthError(
        error instanceof Error
          ? error.message
          : "Unable to reach FastAPI backend"
      );
      return false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    async function loadInitialState() {
      const healthy = await checkHealth();
      if (!active) return;

      if (!healthy) {
        const scheduleRetry = () => {
          retryTimer = setTimeout(async () => {
            if (!active) return;
            const ok = await checkHealth();
            if (!ok && active) scheduleRetry();
          }, 4000);
        };
        scheduleRetry();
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
      if (retryTimer) clearTimeout(retryTimer);
      window.removeEventListener(HISTORY_REFRESH_EVENT, handleRefresh);
    };
  }, [checkHealth, loadHistory]);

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
    <div className="flex min-h-screen bg-[#F5F8EF] text-[#101410] lg:h-screen lg:overflow-hidden">
      <Suspense fallback={<div className="hidden w-72 shrink-0 bg-[#FAFDF6] lg:block lg:h-screen" />}>
        <Sidebar
          history={history}
          historyLoading={historyLoading}
          historyError={historyError}
          desktopOpen={desktopSidebarOpen}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
      </Suspense>

      <div className="flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-y-auto">
        <header className="sticky top-0 z-20 border-b border-[#08482D]/12 bg-[#F5F8EF]/90 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen((prev) => !prev)}
                className="inline-flex rounded-full border border-[#08482D]/15 bg-white p-2 text-[#101410] transition hover:bg-[#DAE7C7]/60 hover:text-[#08482D] lg:hidden"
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
                className="hidden rounded-full border border-[#08482D]/15 bg-white p-2 text-[#101410] transition hover:bg-[#DAE7C7]/60 hover:text-[#08482D] lg:inline-flex"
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
                <h1 className="font-display text-sm font-bold tracking-tight text-[#101410] sm:text-base">
                  Market Research &amp; Product Opportunity Intelligence
                </h1>
                <p className="hidden text-xs text-[#5E5E61] sm:block">
                  City-level demand, competitor, product, and customer analysis
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {user && (
                <div className="hidden items-center gap-2 rounded-full border border-[#08482D]/15 bg-white px-3.5 py-1.5 text-[#101410] shadow-xs sm:inline-flex">
                  <span className="max-w-36 truncate font-medium">
                    {user.email}
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="font-semibold text-[#08482D] hover:underline"
                  >
                    Sign out
                  </button>
                </div>
              )}

              {health ? (
                <div
                  className="inline-flex items-center gap-2 rounded-full border border-[#08482D]/15 bg-[#DAE7C7] px-3.5 py-1.5 font-medium text-[#08482D]"
                  title={`Backend: ${API_BASE_URL} | MongoDB: ${health.database.status}`}
                >
                  <span className="h-2 w-2 rounded-full bg-[#08482D]" />
                  <span>API Connected</span>
                  <span className="hidden text-[#08482D]/75 sm:inline">
                    · DB {health.database.status}
                  </span>
                </div>
              ) : healthError ? (
                <button
                  type="button"
                  onClick={() => void checkHealth()}
                  className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 font-medium text-amber-800 transition hover:bg-amber-100"
                  title={`${API_BASE_URL}: ${healthError} (Click to retry)`}
                >
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <span>Backend Offline</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-full border border-[#08482D]/12 bg-white px-3.5 py-1.5 font-medium text-[#5E5E61]">
                  <span className="h-2 w-2 rounded-full bg-[#5E5E61]/50" />
                  <span>Checking API...</span>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {!authChecked ? (
            <div className="rounded-3xl border border-[#08482D]/12 bg-white p-8 text-center text-sm text-[#5E5E61]">
              Verifying workspace session...
            </div>
          ) : user ? (
            children
          ) : (
            <Suspense
              fallback={
                <div className="rounded-3xl border border-[#08482D]/12 bg-white p-8 text-center text-sm text-[#5E5E61]">
                  Loading workspace login...
                </div>
              }
            >
              <AuthGate onAuthenticated={handleAuthenticated} />
            </Suspense>
          )}
        </main>
      </div>
    </div>
  );
}
