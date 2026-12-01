"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppShell, triggerHistoryRefresh } from "@/components/AppShell";
import { ResearchDashboardSections } from "@/components/DashboardSections";
import { ExportPdfButton } from "@/components/ExportPdfButton";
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
      <div className="rounded-[28px] border border-[#08482D]/12 bg-white p-10 text-center shadow-xs">
        <span className="inline-flex rounded-full bg-[#DAE7C7] px-3.5 py-1 text-xs font-semibold text-[#08482D]">
          Workspace Empty
        </span>
        <h2 className="mt-3 font-display text-2xl font-bold text-[#101410]">
          No Investigation Selected
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-[#5E5E61]">
          Start a new market research study or select a previous investigation
          from the Research History sidebar.
        </p>
        <div className="mx-auto mt-6 w-fit rounded-full border-[1.5px] border-dashed border-[#08482D]/45 p-1.5">
          <Link
            href="/research"
            className="inline-flex items-center justify-center rounded-full bg-[#08482D] px-6 py-2.5 text-sm font-medium text-white transition hover:bg-[#063A24]"
          >
            Start New Research →
          </Link>
        </div>
      </div>
    );
  }

  const activeScope = results?.input || statusData?.input;
  const isInProgress =
    statusData?.status === "pending" || statusData?.status === "processing";

  return (
    <div className="space-y-6">
      <section className="rounded-[28px] border border-[#08482D]/12 bg-white p-5 shadow-xs sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#08482D]">
              Intelligence Dashboard
            </span>
            <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-[#101410] sm:text-2xl">
              {activeScope
                ? `${activeScope.product_category} · ${activeScope.target_city}`
                : "Loading Investigation..."}
            </h2>
            <p className="mt-1 text-sm text-[#5E5E61]">
              {activeScope
                ? `Target Audience: ${activeScope.target_audience}`
                : `Research ID: ${researchId}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ExportPdfButton
              results={results}
              report={report}
              disabled={loading || isInProgress}
            />
            <Link
              href="/research"
              className="inline-flex w-fit items-center justify-center rounded-full border border-[#08482D]/20 bg-[#FAFDF6] px-5 py-2.5 text-sm font-medium text-[#08482D] transition hover:bg-[#DAE7C7]/60"
            >
              ← New Research
            </Link>
          </div>
        </div>

        {isInProgress && statusData && (
          <div className="mt-5 rounded-2xl border border-[#08482D]/20 bg-[#F5F8EF] p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-[#101410]">
                Research is running ({statusData.current_step ?? statusData.status})...
              </p>
              <span className="rounded-full bg-[#DAE7C7] px-2.5 py-0.5 text-xs font-semibold uppercase text-[#08482D]">
                {statusData.status}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(statusData.modules_status ?? {}).map(([mod, st]) => (
                <span
                  key={mod}
                  className="rounded-full border border-[#08482D]/15 bg-white px-3 py-0.5 text-[11px] text-[#5E5E61]"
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
            className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {errorMessage}
          </div>
        )}

        {results?.status === "failed" && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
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
        <div className="rounded-[28px] border border-[#08482D]/12 bg-white p-8 text-center text-sm text-[#5E5E61]">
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
          <div className="rounded-[28px] border border-[#08482D]/12 bg-white p-6 text-sm text-[#5E5E61]">
            Loading research dashboard...
          </div>
        }
      >
        <ResultsDashboardContent />
      </Suspense>
    </AppShell>
  );
}
