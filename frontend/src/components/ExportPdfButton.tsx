"use client";

import React, { useState } from "react";
import { downloadResearchPdf } from "../lib/pdfExport";
import type { ReportResponse, ResearchJobResults } from "../lib/api";

interface ExportPdfButtonProps {
  results: ResearchJobResults | null;
  report: ReportResponse | null;
  disabled?: boolean;
}

export function ExportPdfButton({
  results,
  report,
  disabled = false,
}: ExportPdfButtonProps) {
  const [exporting, setExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleExport() {
    if (!results || exporting || disabled) return;
    setExporting(true);
    setErrorMessage(null);

    try {
      downloadResearchPdf(results, report);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to export PDF report."
      );
    } finally {
      setExporting(false);
    }
  }

  const isDisabled = disabled || exporting || !results;

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <button
        type="button"
        onClick={handleExport}
        disabled={isDisabled}
        aria-label="Export PDF"
        className="inline-flex items-center justify-center gap-2 rounded-full bg-[#08482D] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#063A24] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="h-4 w-4"
          aria-hidden="true"
        >
          <path
            d="M10 3v9m0 0l-3.5-3.5M10 12l3.5-3.5M4 14.5v1A1.5 1.5 0 005.5 17h9a1.5 1.5 0 001.5-1.5v-1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>{exporting ? "Exporting PDF..." : "Export PDF"}</span>
      </button>

      {errorMessage && (
        <p role="alert" className="text-xs font-medium text-rose-700">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
