import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ResearchDashboardSections } from "../src/components/DashboardSections";
import { OpportunityScoreGauge, HorizontalBarChart } from "../src/components/Charts";
import type { ReportResponse, ResearchJobResults } from "../src/lib/api";

function renderDashboard(
  results: ResearchJobResults,
  report: ReportResponse | null = null
): string {
  return renderToStaticMarkup(
    React.createElement(ResearchDashboardSections, { results, report })
  );
}

test("handles completely empty metrics and missing nested fields without crashing", () => {
  const emptyResults = {
    research_id: "res_empty",
    input: {
      product_category: "Specialty Coffee",
      target_city: "Jaipur",
      target_audience: "Students",
    },
    status: "completed",
    current_step: "completed",
    modules_status: {},
    raw_data: {},
    normalized_data: {
      total_modules: 0,
      available_modules: [],
      unconfigured_modules: [],
      failed_modules: [],
      validation_warnings: [],
      modules: {},
    },
    metrics: {} as ResearchJobResults["metrics"],
    opportunity_scoring: null,
    opportunity_ids: [],
    report_id: null,
    errors: [],
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
    started_at: null,
    completed_at: null,
  } satisfies ResearchJobResults;

  const html = renderDashboard(emptyResults, null);
  assert.ok(html.includes("Specialty Coffee"));
  assert.ok(html.includes("Data Unavailable"));
  assert.ok(!html.includes("undefined"));
  assert.ok(!html.includes("NaN"));
  // Ensure undefined !== null bug does not render fake Google Search/Blinkit bar charts
  assert.ok(!html.includes("Google Search Competitors"));
  assert.ok(!html.includes("Blinkit Listings ("));
});

test("handles null and undefined nested metric counts safely", () => {
  const partialResults = {
    research_id: "res_partial",
    input: undefined as unknown as ResearchJobResults["input"],
    status: "processing",
    current_step: "competitor_discovery",
    modules_status: {},
    raw_data: {},
    normalized_data: undefined as unknown as ResearchJobResults["normalized_data"],
    metrics: {
      data_sufficiency: undefined as unknown as ResearchJobResults["metrics"]["data_sufficiency"],
      demand_metrics: { available: true, interest_index: null, record_count: 3 },
      competition_metrics: {
        available: true,
        online_competitor_count: undefined as unknown as number | null,
        local_competitor_count: null,
        average_local_rating: undefined as unknown as number | null,
      },
      product_metrics: {
        available: true,
        primary_platform_product_count: null,
        cross_platform_product_count: undefined as unknown as number | null,
      },
      customer_pain_metrics: {
        available: true,
        review_count: undefined as unknown as number | null,
        negative_sentiment_ratio: undefined as unknown as number | null,
      },
    },
    opportunity_scoring: {
      status: "insufficient_data",
      overall_score: null,
      tier: null,
      confidence: 0,
      available_dimensions: 0,
      min_required_dimensions: 2,
      weights_config: undefined as unknown as Record<string, number>,
      dimensions: undefined as unknown as ResearchJobResults["opportunity_scoring"] extends infer T
        ? T extends { dimensions: infer D }
          ? D
          : never
        : never,
      explanation: "",
    },
    opportunity_ids: [],
    report_id: null,
    errors: [],
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
    started_at: null,
    completed_at: null,
  } satisfies ResearchJobResults;

  const html = renderDashboard(partialResults, {
    report_id: "rep_1",
    research_id: "res_partial",
    status: "llm_failed",
    llm_generated: false,
    input: {
      product_category: "Coffee",
      target_city: "Jaipur",
      target_audience: "Students",
    },
    executive_summary: null,
    sections: {
      market_overview: {
        title: "Market Overview",
        summary: "Partial overview",
        key_points: undefined as unknown as string[],
        data_available: false,
        unavailable_reason: "Pending",
      },
    },
    error: "LLM timeout",
    message: "LLM report generation failed: LLM timeout",
  });

  assert.ok(html.includes("Unavailable"));
  assert.ok(html.includes("LLM report generation failed: LLM timeout"));
  assert.ok(!html.includes("NaN"));
  assert.ok(!html.includes("undefined"));
  assert.ok(!html.includes("Google Search Competitors"));
  assert.ok(!html.includes("Google Maps Local Competitors"));
});

test("displays meaningful error details for failed research jobs", () => {
  const failedResults: ResearchJobResults = {
    research_id: "res_failed",
    input: {
      product_category: "Protein Bars",
      target_city: "Delhi",
      target_audience: "Athletes",
    },
    status: "failed",
    current_step: "normalizing_data",
    modules_status: { demand_analysis: "failed" },
    raw_data: {},
    normalized_data: {
      total_modules: 1,
      available_modules: [],
      unconfigured_modules: [],
      failed_modules: ["demand_analysis"],
      validation_warnings: [],
      modules: {
        demand_analysis: {
          source: "scrapingdog_google_trends",
          priority: "P0",
          status: "failed",
          data_available: false,
          record_count: 0,
          normalized_data: null,
          validation_warnings: [],
          error: "Upstream 503",
        },
      },
    },
    metrics: {} as ResearchJobResults["metrics"],
    opportunity_scoring: null,
    opportunity_ids: [],
    report_id: null,
    errors: [
      { module: "orchestrator", error: "Database write interrupted" },
      { module: "demand_analysis", error: "Upstream 503" },
    ],
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
    started_at: "2026-11-30T00:00:01Z",
    completed_at: "2026-11-30T00:00:05Z",
  };

  const html = renderDashboard(failedResults, null);
  assert.ok(html.includes("Research investigation failed at step:"));
  assert.ok(html.includes("Database write interrupted"));
  assert.ok(html.includes("Upstream 503"));
  assert.ok(html.includes("Failed"));
});

test("charts guard against non-finite values", () => {
  const gaugeHtml = renderToStaticMarkup(
    React.createElement(OpportunityScoreGauge, {
      score: Number.NaN,
      tier: null,
      confidence: Number.NaN,
    })
  );
  assert.ok(!gaugeHtml.includes("NaN"));
  assert.ok(gaugeHtml.includes("Insufficient Data"));

  const barHtml = renderToStaticMarkup(
    React.createElement(HorizontalBarChart, {
      data: [{ label: "Bad", value: Number.NaN }],
    })
  );
  assert.equal(barHtml, "");
});

test("renders N/A instead of ₹0 for zero/missing prices and flags estimated demand proxy", () => {
  const results: ResearchJobResults = {
    research_id: "res_proxy_price",
    input: {
      product_category: "Coffee",
      target_city: "Jaipur",
      target_audience: "Students",
    },
    status: "completed",
    current_step: "completed",
    modules_status: { demand_analysis: "completed", product_intelligence: "completed" },
    raw_data: {},
    normalized_data: {
      total_modules: 2,
      available_modules: ["demand_analysis", "product_intelligence"],
      unconfigured_modules: [],
      failed_modules: [],
      validation_warnings: [],
      modules: {
        product_intelligence: {
          source: "scrapingdog_blinkit_search",
          priority: "P0",
          status: "completed",
          data_available: true,
          record_count: 1,
          normalized_data: {
            module: "product_intelligence",
            source: "scrapingdog_blinkit_search",
            data_present: true,
            record_count: 1,
            payload: {
              items: [{ name: "Test Coffee", price: 0 }],
            },
          },
          validation_warnings: [],
          error: null,
        },
      },
    },
    metrics: {
      data_sufficiency: {
        total_modules: 2,
        modules_with_data: 2,
        coverage_ratio: 1,
        not_configured_modules: [],
        failed_modules: [],
        priority_coverage: {},
        sufficient_for_full_analysis: true,
      },
      demand_metrics: {
        available: true,
        data_status: "estimated_proxy",
        is_estimated_proxy: true,
        interest_index: 61,
        record_count: 8,
      },
      competition_metrics: {
        available: false,
        online_competitor_count: null,
        local_competitor_count: null,
        average_local_rating: null,
      },
      product_metrics: {
        available: true,
        primary_platform_product_count: 1,
        cross_platform_product_count: null,
      },
      customer_pain_metrics: {
        available: false,
        review_count: null,
        negative_sentiment_ratio: null,
      },
    },
    opportunity_scoring: null,
    opportunity_ids: [],
    report_id: null,
    errors: [],
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
    started_at: null,
    completed_at: null,
  };

  const html = renderDashboard(results, null);
  assert.ok(!html.includes("₹0"));
  assert.ok(html.includes("N/A"));
  assert.ok(html.includes("Estimated Proxy"));
  assert.ok(html.includes("Estimated Search-Interest Proxy"));
});
