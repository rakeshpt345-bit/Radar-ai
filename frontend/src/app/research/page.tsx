"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell, triggerHistoryRefresh } from "@/components/AppShell";
import { ResearchInputForm } from "@/components/ResearchInputForm";
import { startResearch, type ResearchInput } from "@/lib/api";

function ResearchWorkspaceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const initialCategory = searchParams.get("category") ?? "";
  const initialCity = searchParams.get("city") ?? "";
  const initialAudience = searchParams.get("audience") ?? "";

  async function handleStartResearch(input: ResearchInput) {
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await startResearch(input);
      triggerHistoryRefresh();
      router.push(`/results?id=${encodeURIComponent(result.research_id)}`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Failed to communicate with the backend API."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-4">
      <div className="w-full max-w-5xl">
        <ResearchInputForm
          onSubmit={handleStartResearch}
          isSubmitting={isSubmitting}
          errorMessage={errorMessage}
          initialCategory={initialCategory}
          initialCity={initialCity}
          initialAudience={initialAudience}
        />
      </div>
    </div>
  );
}

export default function ResearchPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="rounded-3xl border border-[#08482D]/12 bg-white p-8 text-center text-sm text-[#5E5E61]">
            Loading research studio...
          </div>
        }
      >
        <ResearchWorkspaceContent />
      </Suspense>
    </AppShell>
  );
}
