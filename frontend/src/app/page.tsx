"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell, triggerHistoryRefresh } from "@/components/AppShell";
import { ResearchInputForm } from "@/components/ResearchInputForm";
import { startResearch, type ResearchInput } from "@/lib/api";

export default function HomePage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
    <AppShell>
      <div className="flex min-h-[calc(100vh-7rem)] items-center justify-center py-4">
        <div className="w-full max-w-5xl">
          <ResearchInputForm
            onSubmit={handleStartResearch}
            isSubmitting={isSubmitting}
            errorMessage={errorMessage}
          />
        </div>
      </div>
    </AppShell>
  );
}
