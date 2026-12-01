"use client";

import { useState, type FormEvent } from "react";
import type { ResearchInput } from "@/lib/api";

interface ResearchInputFormProps {
  onSubmit: (input: ResearchInput) => Promise<void>;
  isSubmitting: boolean;
  errorMessage: string | null;
  initialCategory?: string;
  initialCity?: string;
  initialAudience?: string;
}

export function ResearchInputForm({
  onSubmit,
  isSubmitting,
  errorMessage,
  initialCategory = "",
  initialCity = "",
  initialAudience = "",
}: ResearchInputFormProps) {
  const [productCategory, setProductCategory] = useState(initialCategory);
  const [targetCity, setTargetCity] = useState(initialCity);
  const [targetAudience, setTargetAudience] = useState(initialAudience);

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
      className="w-full rounded-[32px] border border-[#08482D]/12 bg-white p-6 shadow-xs sm:p-10"
    >
      <div className="flex flex-col gap-3 border-b border-[#08482D]/10 pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-[#DAE7C7] px-3.5 py-1 text-xs font-semibold text-[#08482D]">
            RADAR AI · Market Study Setup
          </span>
          <h2
            id="research-input-heading"
            className="mt-3 font-display text-3xl font-bold tracking-tight text-[#101410] sm:text-4xl"
          >
            New Market Research
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5E5E61] sm:text-base">
            Enter the product category, target city, and target audience to
            explore demand, competition, available products, and customer
            feedback.
          </p>
        </div>

        <span className="font-hand hidden shrink-0 rotate-[6deg] text-2xl text-[#08482D] sm:block">
          City-verified pins
        </span>
      </div>

      <form onSubmit={handleSubmit} className="mt-8 space-y-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div>
            <label
              htmlFor="product-category"
              className="block text-xs font-semibold uppercase tracking-wide text-[#5E5E61]"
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
              className="mt-2 w-full rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 px-4 py-3.5 text-sm text-[#101410] placeholder:text-[#5E5E61]/65 focus:border-[#08482D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#08482D]/15 sm:text-base"
            />
            <p className="mt-1.5 text-xs text-[#5E5E61]">
              The product niche or service category you want to evaluate.
            </p>
          </div>

          <div>
            <label
              htmlFor="target-city"
              className="block text-xs font-semibold uppercase tracking-wide text-[#5E5E61]"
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
              className="mt-2 w-full rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 px-4 py-3.5 text-sm text-[#101410] placeholder:text-[#5E5E61]/65 focus:border-[#08482D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#08482D]/15 sm:text-base"
            />
            <p className="mt-1.5 text-xs text-[#5E5E61]">
              The city-level market where you plan to launch or research.
            </p>
          </div>

          <div>
            <label
              htmlFor="target-audience"
              className="block text-xs font-semibold uppercase tracking-wide text-[#5E5E61]"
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
              className="mt-2 w-full rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 px-4 py-3.5 text-sm text-[#101410] placeholder:text-[#5E5E61]/65 focus:border-[#08482D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#08482D]/15 sm:text-base"
            />
            <p className="mt-1.5 text-xs text-[#5E5E61]">
              The primary customer segment you intend to serve.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t border-[#08482D]/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-[#5E5E61] sm:text-sm">
            Clicking Start Research submits your scope to the FastAPI backend
            and opens the intelligence dashboard.
          </p>
          <div className="w-fit rounded-full border-[1.5px] border-dashed border-[#08482D]/45 p-1.5">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#08482D] px-8 py-3.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#063A24] focus:outline-none focus:ring-2 focus:ring-[#08482D] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:text-base"
            >
              {isSubmitting ? "Starting Research..." : "Start Research →"}
            </button>
          </div>
        </div>
      </form>

      {errorMessage && (
        <div
          role="alert"
          className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {errorMessage}
        </div>
      )}
    </section>
  );
}
