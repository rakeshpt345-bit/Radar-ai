"use client";

import { useState, type FormEvent } from "react";
import type { ResearchInput } from "@/lib/api";

interface ResearchInputFormProps {
  onSubmit: (input: ResearchInput) => Promise<void>;
  isSubmitting: boolean;
  errorMessage: string | null;
}

export function ResearchInputForm({
  onSubmit,
  isSubmitting,
  errorMessage,
}: ResearchInputFormProps) {
  const [productCategory, setProductCategory] = useState("");
  const [targetCity, setTargetCity] = useState("");
  const [targetAudience, setTargetAudience] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !productCategory.trim() ||
      !targetCity.trim() ||
      !targetAudience.trim()
    ) {
      return;
    }

    await onSubmit({
      product_category: productCategory.trim(),
      target_city: targetCity.trim(),
      target_audience: targetAudience.trim(),
    });
  }

  return (
    <section
      aria-labelledby="research-input-heading"
      className="w-full rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10"
    >
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            RADAR AI · Market Study Setup
          </span>
          <h2
            id="research-input-heading"
            className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
          >
            New Market Research
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            Enter the product category, target city, and target audience to
            explore demand, competition, available products, and customer
            feedback.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-8 space-y-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div>
            <label
              htmlFor="product-category"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Product Category
            </label>
            <input
              id="product-category"
              name="product_category"
              type="text"
              required
              value={productCategory}
              onChange={(e) => setProductCategory(e.target.value)}
              placeholder="e.g., Specialty Coffee, Ergonomic Chairs"
              className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50/60 px-4 py-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:text-base"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              The product niche or service category you want to evaluate.
            </p>
          </div>

          <div>
            <label
              htmlFor="target-city"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Target City
            </label>
            <input
              id="target-city"
              name="target_city"
              type="text"
              required
              value={targetCity}
              onChange={(e) => setTargetCity(e.target.value)}
              placeholder="e.g., Austin, Bengaluru, Jaipur"
              className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50/60 px-4 py-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:text-base"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              The city-level market where you plan to launch or research.
            </p>
          </div>

          <div>
            <label
              htmlFor="target-audience"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
            >
              Target Audience
            </label>
            <input
              id="target-audience"
              name="target_audience"
              type="text"
              required
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder="e.g., Remote workers, men, young families"
              className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50/60 px-4 py-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:text-base"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              The primary customer segment you intend to serve.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t border-slate-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-slate-500 sm:text-sm">
            Clicking Start Research submits your scope to the FastAPI backend
            and opens the intelligence dashboard.
          </p>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-7 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:text-base"
          >
            {isSubmitting ? "Starting Research..." : "Start Research"}
          </button>
        </div>
      </form>

      {errorMessage && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {errorMessage}
        </div>
      )}
    </section>
  );
}
