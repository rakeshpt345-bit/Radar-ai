"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppShell, triggerHistoryRefresh } from "@/components/AppShell";
import { ResearchDashboardSections } from "@/components/DashboardSections";
import {
  fetchReport,
  fetchResearchResults,
  fetchResearchStatus,
  type ReportResponse,
  type ResearchJobResults,
  type ResearchStatusResponse,
} from "@/lib/api";

function ResultsDashboardContent() {
  const searchParams = useSearchParams();
  const researchId = searchParams.get("id")?.trim() || "";

  const [statusData, setStatusData] = useState<ResearchStatusResponse | null>(
    null
  );
  const [results, setResults] = useState<ResearchJobResults | null>(null);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(researchId));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!researchId) {
      setStatusData(null);
      setResults(null);
      setReport(null);
      setLoading(false);
      setErrorMessage(null);
      return;
    }

    let active = true;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;

    setLoading(true);
    setErrorMessage(null);
    setResults(null);
    setReport(null);

    async function pollOrLoad() {
      try {
        const status = await fetchResearchStatus(researchId);
        if (!active) return;
        setStatusData(status);

        if (status.status === "pending" || status.status === "processing") {
          setLoading(false);
          pollTimer = setTimeout(pollOrLoad, 2000);
          return;
        }

        const [fullResults, reportData] = await Promise.all([
          fetchResearchResults(researchId),
          fetchReport(status.report_id || researchId).catch(() => null),
        ]);
        if (!active) return;
        setResults(fullResults);
        setReport(reportData);
        setLoading(false);
        triggerHistoryRefresh();
      } catch (error) {
        if (!active) return;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Failed to load research investigation."
        );
        setLoading(false);
      }
    }

    void pollOrLoad();

    return () => {
      active = false;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [researchId]);

  if (!researchId) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">
          No Investigation Selected
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          Start a new market research study or select a previous investigation
          from the Research History sidebar.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
        >
          Start New Research
        </Link>
      </div>
    );
  }

  const activeScope = results?.input || statusData?.input;
  const isInProgress =
    statusData?.status === "pending" || statusData?.status === "processing";

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              Intelligence Dashboard
            </p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900 sm:text-xl">
              {activeScope
                ? `${activeScope.product_category} · ${activeScope.target_city}`
                : "Loading Investigation..."}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {activeScope
                ? `Target Audience: ${activeScope.target_audience}`
                : `Research ID: ${researchId}`}
            </p>
          </div>

          <Link
            href="/"
            className="inline-flex w-fit items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
          >
            ← New Research
          </Link>
        </div>

        {isInProgress && statusData && (
          <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-indigo-900">
                Research is running ({statusData.current_step ?? statusData.status})...
              </p>
              <span className="text-xs font-semibold uppercase text-indigo-700">
                {statusData.status}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(statusData.modules_status ?? {}).map(([mod, st]) => (
                <span
                  key={mod}
                  className="rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] text-slate-700"
                >
                  {mod.replace(/_/g, " ")}: {st}
                </span>
              ))}
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {errorMessage}
          </div>
        )}

        {results?.status === "failed" && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            Research job failed.{" "}
            {Array.isArray(results.errors) && results.errors.length > 0
              ? results.errors
                  .map((e) => `${e.module}: ${e.error}`)
                  .join("; ")
              : "Check module details below."}
          </div>
        )}
      </section>

      {loading && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Fetching research status and results...
        </div>
      )}

      {results && <ResearchDashboardSections results={results} report={report} />}
    </div>
  );
}

export default function ResultsPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            Loading research dashboard...
          </div>
        }
      >
        <ResultsDashboardContent />
      </Suspense>
    </AppShell>
  );
}
