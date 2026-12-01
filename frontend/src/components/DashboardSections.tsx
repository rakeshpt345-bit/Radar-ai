"use client";

import React, { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  HorizontalBarChart,
  OpportunityScoreGauge,
  TrendLineChart,
  type BarDatum,
  type TrendPoint,
} from "./Charts";
import {
  CompetitorLocationMap,
  buildCompetitorList,
  extractValidLatLng,
  type LatLngPoint,
} from "./CompetitorLocationMap";
import type {
  NormalizedModuleEntry,
  ReportResponse,
  ResearchJobResults,
} from "../lib/api";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function getPayloadItems(mod?: NormalizedModuleEntry): Record<string, unknown>[] {
  const payload = mod?.normalized_data?.payload;
  if (!payload || typeof payload !== "object") return [];
  if (Array.isArray(payload.items)) {
    return payload.items.filter(
      (i): i is Record<string, unknown> => Boolean(i && typeof i === "object")
    );
  }
  if (Array.isArray(payload.results)) {
    return payload.results.filter(
      (i): i is Record<string, unknown> => Boolean(i && typeof i === "object")
    );
  }
  return [];
}

function UnavailableBox({
  title = "Data Unavailable",
  reason,
}: {
  title?: string;
  reason: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[#08482D]/25 bg-[#F5F8EF]/70 p-4">
      <p className="text-sm font-semibold text-[#101410]">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-[#5E5E61]">{reason}</p>
    </div>
  );
}

function SectionShell({
  id,
  title,
  subtitle,
  badge,
  span = "half",
  children,
}: {
  id: string;
  title: string;
  subtitle: string;
  badge: { label: string; tone: "neutral" | "success" | "warn" | "error" };
  span?: "full" | "half";
  children: ReactNode;
}) {
  const badgeStyles = {
    neutral: "border-[#08482D]/15 bg-[#F5F8EF] text-[#5E5E61]",
    success: "border-[#08482D]/20 bg-[#DAE7C7] text-[#08482D]",
    warn: "border-amber-200 bg-amber-50 text-amber-800",
    error: "border-rose-200 bg-rose-50 text-rose-700",
  }[badge.tone];

  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={`scroll-mt-20 rounded-[28px] border border-[#08482D]/12 bg-white p-5 shadow-xs sm:p-6 ${
        span === "full" ? "lg:col-span-2" : ""
      }`}
    >
      <div className="flex flex-col gap-2 border-b border-[#08482D]/10 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3
            id={`${id}-title`}
            className="font-display text-lg font-bold tracking-tight text-[#101410]"
          >
            {title}
          </h3>
          <p className="mt-0.5 text-sm text-[#5E5E61]">{subtitle}</p>
        </div>
        <span
          className={`inline-flex w-fit shrink-0 items-center rounded-full border px-3 py-0.5 text-[11px] font-semibold ${badgeStyles}`}
        >
          {badge.label}
        </span>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function moduleFailureOrMissingReason(
  mod: NormalizedModuleEntry | undefined,
  fallbackLabel: string,
  jobStatus?: string
): string {
  if (!mod) {
    return jobStatus === "failed"
      ? `${fallbackLabel} did not complete because the research job failed.`
      : `${fallbackLabel} has not run yet.`;
  }
  if (mod.status === "failed") {
    return `${fallbackLabel} failed: ${mod.error || "Unknown module error."}`;
  }
  if (mod.status === "not_configured") {
    return `${fallbackLabel} is awaiting Scrapingdog configuration; no fabricated data was generated.`;
  }
  if (!mod.data_available) {
    return `${fallbackLabel} returned zero records for this query.`;
  }
  return "";
}

export function ResearchDashboardSections({
  results,
  report,
}: {
  results: ResearchJobResults;
  report: ReportResponse | null;
}) {
  const modules = results?.normalized_data?.modules ?? {};
  const metrics = results?.metrics;
  const scoring = results?.opportunity_scoring ?? null;
  const sufficiency = metrics?.data_sufficiency;
  const inputScope = results?.input;
  const jobErrors = Array.isArray(results?.errors) ? results.errors : [];

  const demandMetrics = metrics?.demand_metrics;
  const competitionMetrics = metrics?.competition_metrics;
  const productMetrics = metrics?.product_metrics;
  const painMetrics = metrics?.customer_pain_metrics;

  const demandMod = modules.demand_analysis;
  const searchCompMod = modules.competitor_discovery;
  const localCompMod = modules.local_competition;
  const blinkitMod = modules.product_intelligence;
  const instamartMod = modules.cross_platform_intelligence;
  const painMod = modules.customer_pain_analysis;

  // Extract structured items when modules have real data
  const demandItems = getPayloadItems(demandMod);
  const trendPoints: TrendPoint[] = demandItems
    .map((item) => {
      const label = String(item.date ?? item.label ?? item.term ?? "").trim();
      const rawVal = item.value ?? item.interest ?? item.score;
      if (rawVal === null || rawVal === undefined || rawVal === "") return null;
      const num = typeof rawVal === "number" ? rawVal : Number(rawVal);
      return label && Number.isFinite(num) ? { label, value: num } : null;
    })
    .filter((p): p is TrendPoint => p !== null);

  const searchCompItems = useMemo(
    () => getPayloadItems(searchCompMod),
    [searchCompMod]
  );
  const localCompItems = useMemo(
    () => getPayloadItems(localCompMod),
    [localCompMod]
  );
  const targetCity = inputScope?.target_city || "";
  const localPayload = localCompMod?.normalized_data?.payload;
  const rawCityCenter =
    localPayload &&
    typeof localPayload === "object" &&
    localPayload.city_center &&
    typeof localPayload.city_center === "object"
      ? extractValidLatLng(localPayload.city_center as Record<string, unknown>)
      : null;
  const centerLat = rawCityCenter?.latitude ?? null;
  const centerLng = rawCityCenter?.longitude ?? null;
  const cityCenter = useMemo<LatLngPoint | null>(
    () =>
      centerLat !== null && centerLng !== null
        ? { latitude: centerLat, longitude: centerLng }
        : null,
    [centerLat, centerLng]
  );

  const observedCompetitors = useMemo(
    () => buildCompetitorList(localCompItems, searchCompItems, targetCity),
    [localCompItems, searchCompItems, targetCity]
  );
  const [selectedCompetitorId, setSelectedCompetitorId] = useState<string | null>(
    null
  );
  const [clientGeocodedIds, setClientGeocodedIds] = useState<
    Record<string, LatLngPoint>
  >({});

  useEffect(() => {
    setSelectedCompetitorId(null);
    setClientGeocodedIds({});
  }, [results?.research_id, targetCity]);

  const blinkitItems = getPayloadItems(blinkitMod);
  const instamartItems = getPayloadItems(instamartMod);
  const painItems = getPayloadItems(painMod);

  const onlineCompetitorCount = competitionMetrics?.online_competitor_count;
  const localCompetitorCount = competitionMetrics?.local_competitor_count;
  const competitorBars: BarDatum[] = [];
  if (isFiniteNumber(onlineCompetitorCount)) {
    competitorBars.push({
      label: "Google Search Competitors",
      value: onlineCompetitorCount,
      colorClass: "bg-[#08482D]",
    });
  }
  if (isFiniteNumber(localCompetitorCount)) {
    competitorBars.push({
      label: "Google Maps Local Competitors",
      value: localCompetitorCount,
      colorClass: "bg-[#2B7A54]",
    });
  }

  const primaryProductCount = productMetrics?.primary_platform_product_count;
  const crossProductCount = productMetrics?.cross_platform_product_count;
  const productBars: BarDatum[] = [];
  if (isFiniteNumber(primaryProductCount)) {
    productBars.push({
      label: "Blinkit Listings",
      value: primaryProductCount,
      colorClass: "bg-[#08482D]",
    });
  }
  if (isFiniteNumber(crossProductCount)) {
    productBars.push({
      label: "Instamart Listings",
      value: crossProductCount,
      colorClass: "bg-[#5B9A68]",
    });
  }

  // Categorized feedback counts if payload contains category field
  const feedbackCategoryCounts = new Map<string, number>();
  for (const item of painItems) {
    const cat = String(
      item.category ?? item.sentiment ?? item.topic ?? ""
    ).trim();
    if (cat) {
      feedbackCategoryCounts.set(cat, (feedbackCategoryCounts.get(cat) ?? 0) + 1);
    }
  }
  const feedbackBars: BarDatum[] = Array.from(
    feedbackCategoryCounts.entries()
  ).map(([label, value]) => ({
    label,
    value,
    colorClass: "bg-rose-600",
  }));

  const scoringDimensions = scoring?.dimensions ?? {};
  const dimensionBars: BarDatum[] = Object.entries(scoringDimensions)
    .filter(([, dim]) => Boolean(dim) && isFiniteNumber(dim?.score))
    .map(([key, dim]) => ({
      label: key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      value: dim.score as number,
      max: 100,
      hint: isFiniteNumber(dim.weight)
        ? `weight ${Math.round(dim.weight * 100)}%`
        : undefined,
      colorClass: "bg-[#08482D]",
    }));

  const weightsConfig = scoring?.weights_config ?? {};
  const hasSufficiency =
    isFiniteNumber(sufficiency?.modules_with_data) &&
    isFiniteNumber(sufficiency?.total_modules);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* A. Research Overview */}
      <SectionShell
        id="research-overview"
        title="Research Overview"
        subtitle="Scope, pipeline execution status, data sufficiency, and overall opportunity score."
        span="full"
        badge={{
          label:
            results.status === "completed"
              ? "Completed"
              : results.status === "failed"
              ? "Failed"
              : "In Progress",
          tone:
            results.status === "completed"
              ? "success"
              : results.status === "failed"
              ? "error"
              : "warn",
        }}
      >
        <div className="space-y-4">
          {results.status === "failed" && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              <p className="font-semibold">
                Research investigation failed at step:{" "}
                {results.current_step ?? "unknown"}
              </p>
              {jobErrors.length > 0 ? (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs">
                  {jobErrors.map((err, idx) => (
                    <li key={`${err.module}-${idx}`}>
                      <span className="font-medium">{err.module}:</span>{" "}
                      {err.error}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs">
                  The pipeline stopped before completing all research modules.
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-3">
              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E5E61]">
                  Product Category
                </p>
                <p className="mt-1 font-display text-base font-bold text-[#101410]">
                  {inputScope?.product_category || "Unavailable"}
                </p>
              </div>
              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E5E61]">
                  Target City
                </p>
                <p className="mt-1 font-display text-base font-bold text-[#101410]">
                  {inputScope?.target_city || "Unavailable"}
                </p>
              </div>
              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E5E61]">
                  Target Audience
                </p>
                <p className="mt-1 font-display text-base font-bold text-[#101410]">
                  {inputScope?.target_audience || "Unavailable"}
                </p>
              </div>
              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E5E61]">
                  Data Sufficiency
                </p>
                <p className="mt-1 font-display text-base font-bold text-[#101410]">
                  {hasSufficiency
                    ? `${sufficiency!.modules_with_data} / ${sufficiency!.total_modules} modules with data`
                    : results.status === "failed"
                    ? "Unavailable (job failed)"
                    : "Pending"}
                </p>
                <p className="mt-0.5 text-xs text-[#5E5E61]">
                  Current step: {results.current_step ?? "unknown"}
                </p>
              </div>
            </div>

            <OpportunityScoreGauge
              score={scoring?.overall_score ?? null}
              tier={scoring?.tier ?? null}
              confidence={scoring?.confidence ?? 0}
            />
          </div>
        </div>
      </SectionShell>

      {/* B. Demand Intelligence */}
      <SectionShell
        id="demand-intelligence"
        title="Demand Intelligence"
        subtitle="Google Trends findings, search interest patterns, and demand observations."
        badge={{
          label: !demandMetrics?.available
            ? "Unavailable"
            : demandMetrics.is_estimated_proxy
            ? "Estimated Proxy"
            : "Google Trends",
          tone: !demandMetrics?.available
            ? "neutral"
            : demandMetrics.is_estimated_proxy
            ? "warn"
            : "success",
        }}
      >
        {demandMetrics?.available ? (
          <div className="space-y-4">
            {demandMetrics.is_estimated_proxy && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                Estimated Search-Interest Proxy: Google Trends was unavailable,
                so this index is derived from observed Google Search SERP and
                buyer-question density rather than official Trends volume.
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E5E61]">
                  Interest Index
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-[#101410]">
                  {isFiniteNumber(demandMetrics.interest_index)
                    ? demandMetrics.interest_index
                    : "N/A"}
                </p>
              </div>
              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E5E61]">
                  Signals Collected
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-[#101410]">
                  {isFiniteNumber(demandMetrics.record_count)
                    ? demandMetrics.record_count
                    : 0}
                </p>
              </div>
            </div>
            {trendPoints.length >= 2 && <TrendLineChart points={trendPoints} />}
            {trendPoints.length === 1 && (
              <HorizontalBarChart
                data={trendPoints.map((p) => ({
                  label: p.label,
                  value: p.value,
                  max: 100,
                }))}
              />
            )}
            {trendPoints.length === 0 && demandItems.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5E5E61]">
                  Observed Search Demand Signals
                </p>
                <ul className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
                  {demandItems.slice(0, 8).map((item, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl border border-[#08482D]/10 bg-[#F5F8EF]/70 px-3 py-2 text-[#101410]"
                    >
                      {String(item.term ?? item.date ?? JSON.stringify(item))}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <UnavailableBox
            reason={moduleFailureOrMissingReason(
              demandMod,
              "Google Trends",
              results.status
            )}
          />
        )}
      </SectionShell>

      {/* C. Competitor Intelligence */}
      <SectionShell
        id="competitor-intelligence"
        title="Competitor Intelligence"
        subtitle="Google Search competitor findings, Google Maps local competition, and interactive location map."
        span="full"
        badge={{
          label: competitionMetrics?.available ? "Data Available" : "Unavailable",
          tone: competitionMetrics?.available ? "success" : "neutral",
        }}
      >
        {competitionMetrics?.available ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <HorizontalBarChart data={competitorBars} />
              {isFiniteNumber(competitionMetrics.average_local_rating) && (
                <p className="text-xs text-[#5E5E61]">
                  Average Google Maps Rating:{" "}
                  <span className="font-semibold text-[#101410]">
                    {competitionMetrics.average_local_rating} / 5
                  </span>
                </p>
              )}
              {observedCompetitors.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#5E5E61]">
                      Observed Competitors ({observedCompetitors.length})
                    </p>
                    <span className="font-hand text-base text-[#08482D]">
                      Click to highlight on map
                    </span>
                  </div>
                  <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs">
                    {observedCompetitors.map((comp) => {
                      const isSelected = selectedCompetitorId === comp.id;
                      const hasPin = Boolean(
                        (comp.latitude !== null && comp.longitude !== null) ||
                          clientGeocodedIds[comp.id]
                      );
                      return (
                        <li key={comp.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedCompetitorId(comp.id)}
                            aria-pressed={isSelected}
                            className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                              isSelected
                                ? "border-[#08482D] bg-[#DAE7C7]/65 ring-1 ring-[#08482D]/25"
                                : "border-[#08482D]/10 bg-[#F5F8EF]/70 hover:border-[#08482D]/25 hover:bg-white"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#101410]">
                                {comp.title}
                              </span>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {hasPin && (
                                  <span className="rounded-full bg-[#DAE7C7] px-2 py-0.5 text-[10px] font-semibold text-[#08482D]">
                                    Pin
                                  </span>
                                )}
                                {comp.rating !== null && (
                                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                    ★ {comp.rating}
                                    {comp.reviews !== null
                                      ? ` (${comp.reviews})`
                                      : ""}
                                  </span>
                                )}
                              </div>
                            </div>
                            {Boolean(
                              comp.address || comp.displayed_link || comp.snippet
                            ) && (
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-[#5E5E61]">
                                {comp.address ??
                                  comp.displayed_link ??
                                  comp.snippet}
                              </p>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <UnavailableBox
                  title="No Competitors in Target City"
                  reason={`No verified competitors matched ${targetCity || "the selected target city"}.`}
                />
              )}
            </div>

            <CompetitorLocationMap
              key={`${results?.research_id ?? "res"}-${targetCity}`}
              targetCity={targetCity}
              cityCenter={cityCenter}
              competitors={observedCompetitors}
              selectedId={selectedCompetitorId}
              onSelectCompetitor={setSelectedCompetitorId}
              onResolvedCoordinates={(resolved) =>
                setClientGeocodedIds((prev) => ({ ...prev, ...resolved }))
              }
            />
          </div>
        ) : (
          <UnavailableBox
            reason={[
              moduleFailureOrMissingReason(
                searchCompMod,
                "Google Search",
                results.status
              ),
              moduleFailureOrMissingReason(
                localCompMod,
                "Google Maps",
                results.status
              ),
            ]
              .filter(Boolean)
              .join(" ")}
          />
        )}
      </SectionShell>

      {/* D. Product Intelligence */}
      <SectionShell
        id="product-intelligence"
        title="Product Intelligence"
        subtitle="Blinkit and Instamart product listings, pricing, and cross-platform comparison."
        badge={{
          label: productMetrics?.available ? "Data Available" : "Unavailable",
          tone: productMetrics?.available ? "success" : "neutral",
        }}
      >
        {productMetrics?.available ? (
          <div className="space-y-4">
            <HorizontalBarChart data={productBars} unit=" SKUs" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-3.5">
                <p className="text-xs font-semibold text-[#101410]">
                  Blinkit Listings ({blinkitItems.length})
                </p>
                {blinkitItems.length > 0 ? (
                  <ul className="mt-2 space-y-1.5 text-xs text-[#5E5E61]">
                    {blinkitItems.slice(0, 5).map((item, idx) => (
                      <li key={idx} className="flex justify-between gap-2">
                        <span className="truncate">
                          {String(item.name ?? item.title ?? item.sku ?? "Item")}
                        </span>
                        {isFiniteNumber(item.price) && item.price > 0 ? (
                          <span className="shrink-0 font-semibold text-[#08482D]">
                            ₹{item.price}
                          </span>
                        ) : (
                          <span className="shrink-0 text-[#5E5E61]/70">N/A</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-xs text-[#5E5E61]">
                    {moduleFailureOrMissingReason(
                      blinkitMod,
                      "Blinkit Search",
                      results.status
                    )}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-3.5">
                <p className="text-xs font-semibold text-[#101410]">
                  Instamart Listings ({instamartItems.length})
                </p>
                {instamartItems.length > 0 ? (
                  <ul className="mt-2 space-y-1.5 text-xs text-[#5E5E61]">
                    {instamartItems.slice(0, 5).map((item, idx) => (
                      <li key={idx} className="flex justify-between gap-2">
                        <span className="truncate">
                          {String(item.name ?? item.title ?? item.sku ?? "Item")}
                        </span>
                        {isFiniteNumber(item.price) && item.price > 0 ? (
                          <span className="shrink-0 font-semibold text-[#08482D]">
                            ₹{item.price}
                          </span>
                        ) : (
                          <span className="shrink-0 text-[#5E5E61]/70">N/A</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-xs text-[#5E5E61]">
                    {moduleFailureOrMissingReason(
                      instamartMod,
                      "Instamart",
                      results.status
                    )}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <UnavailableBox
            reason={[
              moduleFailureOrMissingReason(
                blinkitMod,
                "Blinkit Search",
                results.status
              ),
              moduleFailureOrMissingReason(
                instamartMod,
                "Instamart",
                results.status
              ),
            ]
              .filter(Boolean)
              .join(" ")}
          />
        )}
      </SectionShell>

      {/* E. Customer Intelligence */}
      <SectionShell
        id="customer-intelligence"
        title="Customer Intelligence"
        subtitle="Customer reviews, categorized feedback, common complaints, and pain points."
        badge={{
          label: painMetrics?.available ? "Data Available" : "Unavailable",
          tone: painMetrics?.available ? "success" : "neutral",
        }}
      >
        {painMetrics?.available ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E5E61]">
                  Reviews Analyzed
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-[#101410]">
                  {isFiniteNumber(painMetrics.review_count)
                    ? painMetrics.review_count
                    : 0}
                </p>
              </div>
              <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E5E61]">
                  Negative Sentiment
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-[#101410]">
                  {isFiniteNumber(painMetrics.negative_sentiment_ratio)
                    ? `${Math.round(painMetrics.negative_sentiment_ratio * 100)}%`
                    : "N/A"}
                </p>
              </div>
            </div>
            {feedbackBars.length > 0 && <HorizontalBarChart data={feedbackBars} />}
            {painItems.length > 0 && (
              <ul className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
                {painItems.slice(0, 8).map((item, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl border border-[#08482D]/10 bg-[#F5F8EF]/70 px-3 py-2 text-[#101410]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#101410]">
                        {String(item.place_title ?? item.user ?? "Customer Review")}
                      </span>
                      {isFiniteNumber(item.rating) && (
                        <span className="shrink-0 rounded-full bg-[#DAE7C7] px-2 py-0.5 text-[10px] font-semibold text-[#08482D]">
                          ★ {item.rating}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[#5E5E61]">
                      {String(
                        item.snippet ||
                          item.text ||
                          item.review ||
                          item.comment ||
                          "Rating-only review (no text provided)."
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <UnavailableBox
            reason={moduleFailureOrMissingReason(
              painMod,
              "Google Maps Reviews",
              results.status
            )}
          />
        )}
      </SectionShell>

      {/* F. Opportunity Engine */}
      <SectionShell
        id="opportunity-engine"
        title="Opportunity Engine"
        subtitle="Transparent multi-dimension scoring methodology and weighted opportunity breakdown."
        span="full"
        badge={{
          label: scoring?.status === "scored" ? "Scored" : "Insufficient Data",
          tone: scoring?.status === "scored" ? "success" : "warn",
        }}
      >
        {scoring ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <OpportunityScoreGauge
                score={scoring.overall_score ?? null}
                tier={scoring.tier ?? null}
                confidence={scoring.confidence ?? 0}
              />
              <div className="space-y-4 lg:col-span-2">
                <div className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/80 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#08482D]">
                    Scoring Methodology
                  </p>
                  <p className="mt-1 text-sm text-[#101410]">
                    {scoring.explanation || "No scoring explanation available."}
                  </p>
                  <p className="mt-2 text-xs text-[#5E5E61]">
                    Configured weights: Demand (
                    {Math.round((weightsConfig.market_demand ?? 0.3) * 100)}
                    %), Competition (
                    {Math.round((weightsConfig.competition ?? 0.25) * 100)}
                    %), Product Availability (
                    {Math.round(
                      (weightsConfig.product_availability ?? 0.2) * 100
                    )}
                    %), Customer Pain Points (
                    {Math.round(
                      (weightsConfig.customer_pain_points ?? 0.25) * 100
                    )}
                    %). Minimum required dimensions:{" "}
                    {isFiniteNumber(scoring.min_required_dimensions)
                      ? scoring.min_required_dimensions
                      : 2}
                    .
                  </p>
                </div>

                {dimensionBars.length > 0 && (
                  <HorizontalBarChart data={dimensionBars} unit="/100" />
                )}
              </div>
            </div>

            {Object.keys(scoringDimensions).length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries(scoringDimensions).map(([key, dim]) => {
                  const hasDimScore = isFiniteNumber(dim?.score);
                  const hasContribution = isFiniteNumber(
                    dim?.weighted_contribution
                  );
                  return (
                    <div
                      key={key}
                      className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/70 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#5E5E61]">
                          {key.replace(/_/g, " ")}
                        </p>
                        <span className="font-display text-xs font-bold text-[#08482D]">
                          {hasDimScore ? `${dim.score}/100` : "N/A"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#5E5E61]">
                        {dim?.rationale || "No rationale provided."}
                      </p>
                      <p className="mt-2 text-[11px] text-[#5E5E61]/80">
                        Weight:{" "}
                        {isFiniteNumber(dim?.weight)
                          ? `${Math.round(dim.weight * 100)}%`
                          : "N/A"}
                        {hasContribution
                          ? ` · Contribution: +${dim.weighted_contribution}`
                          : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <UnavailableBox
            reason={
              results.status === "failed"
                ? "Opportunity scoring did not complete because the research job failed."
                : "Opportunity scoring has not completed yet."
            }
          />
        )}
      </SectionShell>

      {/* G. AI Research Report */}
      <SectionShell
        id="ai-research-report"
        title="AI Research Report"
        subtitle="Structured 8-section synthesis grounded strictly in collected research evidence."
        span="full"
        badge={{
          label: report?.llm_generated
            ? `AI Generated (${report.llm_model ?? "LLM"})`
            : report?.status === "llm_failed"
            ? "LLM Failed"
            : results.status === "failed"
            ? "Unavailable"
            : "Evidence Summary Only",
          tone: report?.llm_generated
            ? "success"
            : report?.status === "llm_failed" || results.status === "failed"
            ? "error"
            : "warn",
        }}
      >
        {!report ? (
          <UnavailableBox
            reason={
              results.status === "failed"
                ? "No research report was generated because the research job failed."
                : "Report could not be retrieved for this investigation."
            }
          />
        ) : (
          <div className="space-y-5">
            {report.error && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {report.message || report.error}
              </div>
            )}

            {!report.llm_generated && !report.error && report.message && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {report.message}
              </div>
            )}

            {report.executive_summary && (
              <div className="rounded-2xl border border-[#08482D]/20 bg-[#DAE7C7]/45 p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#08482D]">
                  Executive Summary
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#101410]">
                  {report.executive_summary}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {Object.entries(report.sections ?? {}).map(([key, sec]) => {
                const keyPoints = Array.isArray(sec?.key_points)
                  ? sec.key_points
                  : [];
                return (
                  <article
                    key={key}
                    className="rounded-2xl border border-[#08482D]/10 bg-[#F5F8EF]/65 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-bold text-[#101410]">
                        {sec?.title || key.replace(/_/g, " ")}
                      </h4>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                          sec?.data_available
                            ? "bg-[#DAE7C7] text-[#08482D]"
                            : "bg-white text-[#5E5E61]"
                        }`}
                      >
                        {sec?.data_available
                          ? "Evidence Backed"
                          : "Data Unavailable"}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#5E5E61] sm:text-sm">
                      {sec?.summary || "No section summary available."}
                    </p>
                    {keyPoints.length > 0 && (
                      <ul className="mt-2.5 list-disc space-y-1 pl-4 text-xs text-[#5E5E61]">
                        {keyPoints.map((point, idx) => (
                          <li key={idx}>{point}</li>
                        ))}
                      </ul>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </SectionShell>
    </div>
  );
}
