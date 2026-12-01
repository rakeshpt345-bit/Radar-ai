import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ResearchDashboardSections } from "../src/components/DashboardSections";
import {
  applyOverlapOffsets,
  buildCompetitorList,
  extractValidLatLng,
} from "../src/components/CompetitorLocationMap";
import { OpportunityScoreGauge, HorizontalBarChart } from "../src/components/Charts";
import { ExportPdfButton } from "../src/components/ExportPdfButton";
import {
  buildPdfFilename,
  extractPdfReportData,
  generateResearchPdfBytes,
} from "../src/lib/pdfExport";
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

test("competitor map filters by target city, validates coordinates, and offsets overlaps", () => {
  const localItems = [
    {
      title: "Jaipur Brew",
      data_id: "d1",
      place_id: "p1",
      address: "C Scheme, Jaipur",
      rating: 4.5,
      reviews: 90,
      latitude: 26.9024,
      longitude: 75.8021,
    },
    {
      title: "Jaipur Twin Spot",
      data_id: "d2",
      place_id: "p2",
      address: "C Scheme, Jaipur",
      rating: 4.3,
      reviews: 45,
      latitude: 26.9024,
      longitude: 75.8021,
    },
    {
      title: "Out Of City Cafe",
      data_id: "d3",
      address: "Bandra, Mumbai",
      rating: 4.8,
      reviews: 300,
      latitude: 19.0596,
      longitude: 72.8295,
    },
    {
      title: "Invalid Zero Coords",
      data_id: "d4",
      address: "MI Road, Jaipur",
      latitude: 0,
      longitude: 0,
    },
  ];
  const searchItems = [
    {
      title: "Jaipur Brew",
      place_id: "p1", // duplicate of localItems[0]
      address: "C Scheme, Jaipur",
    },
    {
      title: "Jaipur Local Pack",
      address: "Malviya Nagar, Jaipur",
      rating: 4.1,
      reviews: 20,
    },
  ];

  const competitors = buildCompetitorList(localItems, searchItems, "Jaipur");
  assert.equal(competitors.length, 4); // d3 excluded (Mumbai), duplicate p1 skipped
  assert.ok(!competitors.some((c) => c.title === "Out Of City Cafe"));
  assert.equal(competitors[3].latitude, null); // Invalid (0, 0) rejected

  assert.equal(extractValidLatLng({ latitude: 95, longitude: 75 }), null);

  const validForPins = competitors.filter(
    (c): c is typeof c & { latitude: number; longitude: number } =>
      c.latitude !== null && c.longitude !== null
  );
  const positioned = applyOverlapOffsets(validForPins);
  assert.equal(positioned.length, 2);
  // Overlapping coordinates must be spread apart for display
  assert.notEqual(
    `${positioned[0].displayLat},${positioned[0].displayLng}`,
    `${positioned[1].displayLat},${positioned[1].displayLng}`
  );
});

test("renders Competitor Location Map safely when Google Maps key is unconfigured or competitors exist", () => {
  const results: ResearchJobResults = {
    research_id: "res_map_render",
    input: {
      product_category: "Specialty Coffee",
      target_city: "Jaipur",
      target_audience: "Students",
    },
    status: "completed",
    current_step: "completed",
    modules_status: { local_competition: "completed" },
    raw_data: {},
    normalized_data: {
      total_modules: 1,
      available_modules: ["local_competition"],
      unconfigured_modules: [],
      failed_modules: [],
      validation_warnings: [],
      modules: {
        local_competition: {
          source: "scrapingdog_google_maps",
          priority: "P1",
          status: "completed",
          data_available: true,
          record_count: 1,
          normalized_data: {
            module: "local_competition",
            source: "scrapingdog_google_maps",
            data_present: true,
            record_count: 1,
            payload: {
              city_center: { latitude: 26.9124, longitude: 75.7873 },
              items: [
                {
                  title: "Jaipur Brew",
                  address: "MI Road, Jaipur",
                  rating: 4.6,
                  reviews: 120,
                  latitude: 26.9124,
                  longitude: 75.7873,
                  place_id: "ChIJ_1",
                },
              ],
            },
          },
          validation_warnings: [],
          error: null,
        },
      },
    },
    metrics: {
      data_sufficiency: {
        total_modules: 1,
        modules_with_data: 1,
        coverage_ratio: 1,
        not_configured_modules: [],
        failed_modules: [],
        priority_coverage: {},
        sufficient_for_full_analysis: false,
      },
      demand_metrics: { available: false, interest_index: null, record_count: 0 },
      competition_metrics: {
        available: true,
        online_competitor_count: null,
        local_competitor_count: 1,
        average_local_rating: 4.6,
      },
      product_metrics: {
        available: false,
        primary_platform_product_count: null,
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
  assert.ok(html.includes("Observed Competitors (1)"));
  assert.ok(html.includes("Jaipur Brew"));
  assert.ok(html.includes("Competitor Satellite Map · Jaipur"));
  assert.ok(html.includes("1 mapped pin"));
});

test("generates a valid single-page A4 PDF with real metrics, 4-dimension bar graph, and max 3 recommendations", () => {
  const results: ResearchJobResults = {
    research_id: "res_pdf_full_123",
    input: {
      product_category: "Specialty Coffee",
      target_city: "Jaipur",
      target_audience: "Remote workers",
    },
    status: "completed",
    current_step: "completed",
    modules_status: { demand_analysis: "completed" },
    raw_data: {},
    normalized_data: {
      total_modules: 6,
      available_modules: ["demand_analysis", "competitor_discovery", "product_intelligence", "local_competition", "customer_pain_analysis", "cross_platform_intelligence"],
      unconfigured_modules: [],
      failed_modules: [],
      validation_warnings: [],
      modules: {},
    },
    metrics: {
      data_sufficiency: {
        total_modules: 6,
        modules_with_data: 6,
        coverage_ratio: 1,
        not_configured_modules: [],
        failed_modules: [],
        priority_coverage: {},
        sufficient_for_full_analysis: true,
      },
      demand_metrics: {
        available: true,
        is_estimated_proxy: true,
        interest_index: 64.5,
        record_count: 10,
      },
      competition_metrics: {
        available: true,
        online_competitor_count: 10,
        local_competitor_count: 18,
        average_local_rating: 4.35,
      },
      product_metrics: {
        available: true,
        primary_platform_product_count: 14,
        cross_platform_product_count: 22,
        average_price: 215,
      },
      customer_pain_metrics: {
        available: true,
        review_count: 25,
        negative_sentiment_ratio: 0.32,
      },
    },
    opportunity_scoring: {
      status: "scored",
      overall_score: 72.45,
      tier: "high",
      confidence: 1,
      available_dimensions: 4,
      min_required_dimensions: 2,
      weights_config: {
        market_demand: 0.3,
        competition: 0.25,
        product_availability: 0.2,
        customer_pain_points: 0.25,
      },
      dimensions: {
        market_demand: { weight: 0.3, status: "scored", score: 64.5, rationale: "ok", weighted_contribution: 19.35 },
        competition: { weight: 0.25, status: "scored", score: 78.2, rationale: "ok", weighted_contribution: 19.55 },
        product_availability: { weight: 0.2, status: "scored", score: 76.0, rationale: "ok", weighted_contribution: 15.2 },
        customer_pain_points: { weight: 0.25, status: "scored", score: 73.4, rationale: "ok", weighted_contribution: 18.35 },
      },
      explanation: "Scored 72.45/100",
    },
    opportunity_ids: [],
    report_id: "rep_pdf_123",
    errors: [],
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    started_at: null,
    completed_at: "2026-12-01T00:01:00Z",
  };

  const report: ReportResponse = {
    report_id: "rep_pdf_123",
    research_id: "res_pdf_full_123",
    status: "completed",
    llm_generated: true,
    input: results.input,
    executive_summary: "Strong opportunity in Jaipur for specialty coffee targeting remote workers.",
    sections: {
      final_recommendations: {
        title: "Final Recommendations",
        summary: "Three prioritized actions.",
        key_points: [
          "Rec 1: Launch cold brew subscription around C-Scheme.",
          "Rec 2: Target INR 180-240 price band on Blinkit.",
          "Rec 3: Solve spill-prone lid complaints.",
          "Rec 4: Must NOT appear because max 3 recommendations.",
        ],
        data_available: true,
        unavailable_reason: null,
      },
    },
  };

  const extracted = extractPdfReportData(results, report);
  assert.equal(extracted.overallScore, 72.45);
  assert.equal(extracted.dimensions.length, 4);
  assert.equal(extracted.recommendations.length, 3);
  assert.ok(!extracted.recommendations.some((r) => r.includes("Rec 4")));

  const pdfBytes = generateResearchPdfBytes(results, report);
  const pdfText = new TextDecoder("ascii").decode(pdfBytes);

  assert.ok(pdfText.startsWith("%PDF-1.4"));
  assert.ok(pdfText.includes("%%EOF"));
  assert.ok(pdfText.includes("/Count 1"));
  assert.ok(pdfText.includes("/MediaBox [0 0 595.28 841.89]"));
  assert.ok(pdfText.includes("RADAR AI"));
  assert.ok(pdfText.includes("res_pdf_full_123"));
  assert.ok(pdfText.includes("Specialty Coffee"));
  assert.ok(pdfText.includes("Jaipur"));
  assert.ok(pdfText.includes("Remote workers"));
  assert.ok(pdfText.includes("72.45"));
  assert.ok(pdfText.includes("High Opportunity"));
  assert.ok(pdfText.includes("Market Demand \\(30%\\)"));
  assert.ok(pdfText.includes("Competition \\(25%\\)"));
  assert.ok(pdfText.includes("Product Availability \\(20%\\)"));
  assert.ok(pdfText.includes("Customer Pain Points \\(25%\\)"));
  assert.ok(pdfText.includes("Rec 1:"));
  assert.ok(pdfText.includes("Rec 3:"));
  assert.ok(!pdfText.includes("Rec 4:"));
  assert.equal(buildPdfFilename(results), "radar-ai-specialty-coffee-jaipur-res-pdf.pdf");
});

test("PDF export handles unavailable metrics with N/A without fabricating data", () => {
  const emptyResults: ResearchJobResults = {
    research_id: "res_na_only",
    input: {
      product_category: "Matcha",
      target_city: "Udaipur",
      target_audience: "Gen Z",
    },
    status: "completed",
    current_step: "completed",
    modules_status: {},
    raw_data: {},
    normalized_data: {
      total_modules: 6,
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
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    started_at: null,
    completed_at: null,
  };

  const pdfBytes = generateResearchPdfBytes(emptyResults, null);
  const pdfText = new TextDecoder("ascii").decode(pdfBytes);

  assert.ok(pdfText.includes("/Count 1"));
  assert.ok(pdfText.includes("N/A"));
  assert.ok(!pdfText.includes("undefined"));
  assert.ok(!pdfText.includes("NaN"));

  const btnHtml = renderToStaticMarkup(
    React.createElement(ExportPdfButton, {
      results: emptyResults,
      report: null,
    })
  );
  assert.ok(btnHtml.includes("Export PDF"));
  assert.ok(!btnHtml.includes("disabled=\"\""));
});
