import type {
  DimensionScore,
  ReportResponse,
  ResearchJobResults,
} from "./api";

export interface PdfDimensionBar {
  key: string;
  label: string;
  weightPct: number;
  score: number | null;
  contribution: number | null;
}

export interface PdfReportData {
  researchId: string;
  generatedDate: string;
  productCategory: string;
  targetCity: string;
  targetAudience: string;
  sufficiencyLabel: string;
  overallScore: number | null;
  tierLabel: string;
  confidencePct: number | null;
  dimensions: PdfDimensionBar[];
  insights: Array<{ label: string; value: string }>;
  executiveNote: string | null;
  recommendations: string[];
  recommendationsAvailable: boolean;
}

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 36;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2; // 523.28

const DIMENSION_SPECS: ReadonlyArray<{
  key: string;
  label: string;
  defaultWeightPct: number;
}> = [
  { key: "market_demand", label: "Market Demand", defaultWeightPct: 30 },
  { key: "competition", label: "Competition", defaultWeightPct: 25 },
  {
    key: "product_availability",
    label: "Product Availability",
    defaultWeightPct: 20,
  },
  {
    key: "customer_pain_points",
    label: "Customer Pain Points",
    defaultWeightPct: 25,
  },
];

function isFiniteNum(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function sanitizePdfText(input: string): string {
  return String(input || "")
    .replace(/\u20B9/g, "INR ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022|\u00B7/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/\u2605/g, "*")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfLiteral(text: string): string {
  return sanitizePdfText(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(
  text: string,
  maxWidthPt: number,
  fontSize: number,
  maxLines: number,
  isBold = false
): string[] {
  const cleaned = sanitizePdfText(text);
  if (!cleaned) return [];

  // Helvetica average glyph width ~0.52 * fontSize (bold ~0.55)
  const avgCharWidth = fontSize * (isBold ? 0.55 : 0.51);
  const maxChars = Math.max(8, Math.floor(maxWidthPt / avgCharWidth));
  const words = cleaned.split(" ");
  const lines: string[] = [];
  let current = "";

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length === maxLines) {
          const last = lines[maxLines - 1];
          lines[maxLines - 1] =
            last.length > 3 ? `${last.slice(0, maxChars - 3).trimEnd()}...` : last;
          return lines;
        }
      }
      current = word.length > maxChars ? word.slice(0, maxChars) : word;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function formatTierLabel(
  tier: string | null | undefined,
  score: number | null
): string {
  if (score === null) return "N/A (Insufficient Data)";
  if (tier === "high") return "High Opportunity";
  if (tier === "moderate") return "Moderate Opportunity";
  if (tier === "low") return "Low Opportunity";
  return tier ? String(tier).toUpperCase() : "Scored";
}

function extractRecommendations(report: ReportResponse | null): string[] {
  if (!report || !report.sections) return [];

  const finalSec = report.sections.final_recommendations;
  const candidates: string[] = [];

  if (finalSec && Array.isArray(finalSec.key_points)) {
    for (const point of finalSec.key_points) {
      const cleaned = sanitizePdfText(String(point || ""));
      if (cleaned) candidates.push(cleaned);
      if (candidates.length >= 3) return candidates.slice(0, 3);
    }
  }

  if (
    candidates.length === 0 &&
    finalSec &&
    finalSec.data_available &&
    finalSec.summary
  ) {
    const cleaned = sanitizePdfText(finalSec.summary);
    if (cleaned) candidates.push(cleaned);
  }

  if (candidates.length === 0) {
    const bizSec = report.sections.business_opportunities;
    if (bizSec && bizSec.data_available && Array.isArray(bizSec.key_points)) {
      for (const point of bizSec.key_points) {
        const cleaned = sanitizePdfText(String(point || ""));
        if (cleaned) candidates.push(cleaned);
        if (candidates.length >= 3) break;
      }
    }
  }

  return candidates.slice(0, 3);
}

export function extractPdfReportData(
  results: ResearchJobResults,
  report: ReportResponse | null
): PdfReportData {
  const scope = results?.input;
  const scoring = results?.opportunity_scoring ?? null;
  const metrics = results?.metrics;
  const sufficiency = metrics?.data_sufficiency;
  const demand = metrics?.demand_metrics;
  const comp = metrics?.competition_metrics;
  const prod = metrics?.product_metrics;
  const pain = metrics?.customer_pain_metrics;

  const overallScore = isFiniteNum(scoring?.overall_score)
    ? Number(scoring.overall_score.toFixed(2))
    : null;
  const confidencePct = isFiniteNum(scoring?.confidence)
    ? Math.round(Math.max(0, Math.min(1, scoring.confidence)) * 100)
    : null;

  const sufficiencyLabel =
    isFiniteNum(sufficiency?.modules_with_data) &&
    isFiniteNum(sufficiency?.total_modules)
      ? `${sufficiency.modules_with_data}/${sufficiency.total_modules} modules`
      : "N/A";

  const dimsRecord: Record<string, DimensionScore | undefined> =
    scoring?.dimensions ?? {};

  const dimensions: PdfDimensionBar[] = DIMENSION_SPECS.map((spec) => {
    const dim = dimsRecord[spec.key];
    const weightPct = isFiniteNum(dim?.weight)
      ? Math.round(dim.weight * 100)
      : spec.defaultWeightPct;
    const score = isFiniteNum(dim?.score) ? Number(dim.score.toFixed(2)) : null;
    const contribution = isFiniteNum(dim?.weighted_contribution)
      ? Number(dim.weighted_contribution.toFixed(2))
      : null;
    return {
      key: spec.key,
      label: spec.label,
      weightPct,
      score,
      contribution,
    };
  });

  const demandValue = demand?.available
    ? `${isFiniteNum(demand.interest_index) ? demand.interest_index : "N/A"}${
        demand.is_estimated_proxy ? " (Estimated Search Proxy)" : " (Google Trends)"
      }`
    : "N/A";

  const compCount =
    (isFiniteNum(comp?.online_competitor_count)
      ? comp.online_competitor_count
      : 0) +
    (isFiniteNum(comp?.local_competitor_count) ? comp.local_competitor_count : 0);
  const compValue = comp?.available
    ? `${compCount} total (${
        isFiniteNum(comp.online_competitor_count)
          ? comp.online_competitor_count
          : "N/A"
      } online, ${
        isFiniteNum(comp.local_competitor_count)
          ? comp.local_competitor_count
          : "N/A"
      } local) | Avg Rating: ${
        isFiniteNum(comp.average_local_rating)
          ? `${comp.average_local_rating}/5`
          : "N/A"
      }`
    : "N/A";

  const prodValue = prod?.available
    ? `Blinkit: ${
        isFiniteNum(prod.primary_platform_product_count)
          ? prod.primary_platform_product_count
          : "N/A"
      }, Instamart: ${
        isFiniteNum(prod.cross_platform_product_count)
          ? prod.cross_platform_product_count
          : "N/A"
      } | Avg Price: ${
        isFiniteNum(prod.average_price) && prod.average_price > 0
          ? `INR ${prod.average_price}`
          : "N/A"
      }`
    : "N/A";

  const painValue = pain?.available
    ? `${
        isFiniteNum(pain.negative_sentiment_ratio)
          ? `${Math.round(pain.negative_sentiment_ratio * 100)}% negative`
          : "N/A"
      } across ${
        isFiniteNum(pain.review_count) ? pain.review_count : "N/A"
      } reviews`
    : "N/A";

  const recommendations = extractRecommendations(report);
  const executiveNote = report?.executive_summary
    ? sanitizePdfText(report.executive_summary)
    : scoring?.explanation
    ? sanitizePdfText(scoring.explanation)
    : null;

  const dateSource = results?.completed_at || results?.created_at || "";
  const generatedDate =
    typeof dateSource === "string" && dateSource.length >= 10
      ? dateSource.slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  return {
    researchId: sanitizePdfText(results?.research_id || "N/A"),
    generatedDate,
    productCategory: sanitizePdfText(scope?.product_category || "N/A"),
    targetCity: sanitizePdfText(scope?.target_city || "N/A"),
    targetAudience: sanitizePdfText(scope?.target_audience || "N/A"),
    sufficiencyLabel,
    overallScore,
    tierLabel: formatTierLabel(scoring?.tier, overallScore),
    confidencePct,
    dimensions,
    insights: [
      { label: "Market Demand Index", value: demandValue },
      { label: "Competitor Landscape", value: compValue },
      { label: "Quick-Commerce Supply", value: prodValue },
      { label: "Customer Sentiment", value: painValue },
    ],
    executiveNote,
    recommendations,
    recommendationsAvailable: recommendations.length > 0,
  };
}

function rgbFill(hex: string): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`;
}

function rgbStroke(hex: string): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`;
}

class PdfCanvas {
  private ops: string[] = [];

  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    fillHex?: string,
    strokeHex?: string,
    lineWidth = 0.8
  ): void {
    this.ops.push("q");
    if (lineWidth !== 1) this.ops.push(`${lineWidth.toFixed(2)} w`);
    if (fillHex) this.ops.push(rgbFill(fillHex));
    if (strokeHex) this.ops.push(rgbStroke(strokeHex));
    this.ops.push(
      `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`
    );
    if (fillHex && strokeHex) this.ops.push("B");
    else if (fillHex) this.ops.push("f");
    else this.ops.push("S");
    this.ops.push("Q");
  }

  line(x1: number, y1: number, x2: number, y2: number, strokeHex: string, width = 0.7): void {
    this.ops.push("q");
    this.ops.push(`${width.toFixed(2)} w`);
    this.ops.push(rgbStroke(strokeHex));
    this.ops.push(
      `${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`
    );
    this.ops.push("Q");
  }

  text(
    str: string,
    x: number,
    y: number,
    size: number,
    colorHex: string,
    bold = false
  ): void {
    const font = bold ? "/F2" : "/F1";
    this.ops.push("BT");
    this.ops.push(`${font} ${size.toFixed(2)} Tf`);
    this.ops.push(rgbFill(colorHex));
    this.ops.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`);
    this.ops.push(`(${escapePdfLiteral(str)}) Tj`);
    this.ops.push("ET");
  }

  radarEmblem(cx: number, cy: number): void {
    // Stylized geometric RADAR emblem inside header
    this.ops.push("q");
    this.ops.push(rgbFill("#DAE7C7"));
    this.ops.push(rgbStroke("#DAE7C7"));
    this.ops.push("1.2 w");
    // Outer ring approximated via diamond/octagon or small circle segments
    this.ops.push(
      `${cx.toFixed(2)} ${(cy + 9).toFixed(2)} m ` +
        `${(cx + 9).toFixed(2)} ${cy.toFixed(2)} l ` +
        `${cx.toFixed(2)} ${(cy - 9).toFixed(2)} l ` +
        `${(cx - 9).toFixed(2)} ${cy.toFixed(2)} l h S`
    );
    this.ops.push(
      `${(cx - 3.5).toFixed(2)} ${(cy - 3.5).toFixed(2)} m ` +
        `${(cx + 4.5).toFixed(2)} ${(cy + 4.5).toFixed(2)} l S`
    );
    this.ops.push(
      `${(cx + 2.5).toFixed(2)} ${(cy + 2.5).toFixed(2)} 2.5 2.5 re f`
    );
    this.ops.push("Q");
  }

  toStream(): string {
    return this.ops.join("\n");
  }
}

function buildSinglePagePdfBinary(contentStream: string): Uint8Array {
  const encoder = new TextEncoder();
  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH.toFixed(
      2
    )} ${A4_HEIGHT.toFixed(
      2
    )}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n`,
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
    `6 0 obj\n<< /Length ${encoder.encode(contentStream).length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  const header = "%PDF-1.4\n";
  const chunks: string[] = [header];
  const offsets: number[] = [0];
  let byteCursor = encoder.encode(header).length;

  for (const obj of objects) {
    offsets.push(byteCursor);
    chunks.push(obj);
    byteCursor += encoder.encode(obj).length;
  }

  const xrefOffset = byteCursor;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i < offsets.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  const trailer =
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;

  chunks.push(xrefLines.join(""));
  chunks.push(trailer);

  return encoder.encode(chunks.join(""));
}

export function generateResearchPdfBytes(
  results: ResearchJobResults,
  report: ReportResponse | null
): Uint8Array {
  const data = extractPdfReportData(results, report);
  const c = new PdfCanvas();

  // Page subtle cream background wash
  c.rect(0, 0, A4_WIDTH, A4_HEIGHT, "#F5F8EF");

  // 1. Header Banner (y: 742..808)
  c.rect(MARGIN_X, 742, CONTENT_WIDTH, 66, "#08482D");
  c.radarEmblem(MARGIN_X + 24, 775);
  c.text("RADAR AI", MARGIN_X + 44, 780, 18, "#FFFFFF", true);
  c.text(
    "MARKET OPPORTUNITY INTELLIGENCE REPORT",
    MARGIN_X + 44,
    761,
    8.5,
    "#DAE7C7",
    true
  );

  const idLabel = `Research ID: ${data.researchId}`;
  const trimmedId =
    idLabel.length > 46 ? `${idLabel.slice(0, 43)}...` : idLabel;
  c.text(trimmedId, MARGIN_X + 296, 782, 8.5, "#DAE7C7", true);
  c.text(
    `Date: ${data.generatedDate}   |   Scope: A4 One-Page Brief`,
    MARGIN_X + 296,
    763,
    8,
    "#FFFFFF",
    false
  );

  // 2. Scope Card (Left) + Overall Opportunity Score Card (Right) (y: 624..728)
  const scopeW = 334;
  const scoreX = MARGIN_X + scopeW + 12;
  const scoreW = CONTENT_WIDTH - scopeW - 12;

  c.rect(MARGIN_X, 624, scopeW, 104, "#FFFFFF", "#CBE0AF", 0.9);
  c.text("RESEARCH SCOPE", MARGIN_X + 14, 709, 8.5, "#08482D", true);
  c.line(MARGIN_X + 14, 702, MARGIN_X + scopeW - 14, 702, "#DAE7C7", 0.7);

  c.text("PRODUCT CATEGORY", MARGIN_X + 14, 686, 7.2, "#5E5E61", true);
  c.text(
    wrapText(data.productCategory, 145, 10, 1, true)[0] || "N/A",
    MARGIN_X + 14,
    673,
    10,
    "#101410",
    true
  );

  c.text("TARGET CITY", MARGIN_X + 178, 686, 7.2, "#5E5E61", true);
  c.text(
    wrapText(data.targetCity, 138, 10, 1, true)[0] || "N/A",
    MARGIN_X + 178,
    673,
    10,
    "#101410",
    true
  );

  c.text("TARGET AUDIENCE", MARGIN_X + 14, 650, 7.2, "#5E5E61", true);
  c.text(
    wrapText(data.targetAudience, 145, 9.5, 1, true)[0] || "N/A",
    MARGIN_X + 14,
    637,
    9.5,
    "#101410",
    true
  );

  c.text("DATA SUFFICIENCY", MARGIN_X + 178, 650, 7.2, "#5E5E61", true);
  c.text(
    `${data.sufficiencyLabel}${
      data.confidencePct !== null ? ` (${data.confidencePct}% conf.)` : ""
    }`,
    MARGIN_X + 178,
    637,
    9,
    "#101410",
    false
  );

  // Score Card
  c.rect(scoreX, 624, scoreW, 104, "#FFFFFF", "#08482D", 1.1);
  c.rect(scoreX, 722, scoreW, 6, "#08482D");
  c.text("OPPORTUNITY SCORE", scoreX + 14, 704, 8, "#5E5E61", true);
  const bigScore =
    data.overallScore !== null ? data.overallScore.toFixed(2) : "N/A";
  c.text(bigScore, scoreX + 14, 667, 26, "#08482D", true);
  if (data.overallScore !== null) {
    c.text("/ 100", scoreX + 86, 670, 10, "#5E5E61", false);
  }
  const tierBg =
    data.overallScore === null
      ? "#E5E7EB"
      : data.overallScore >= 70
      ? "#08482D"
      : data.overallScore >= 45
      ? "#D97706"
      : "#B91C1C";
  const tierFg = data.overallScore === null ? "#374151" : "#FFFFFF";
  c.rect(scoreX + 14, 637, scoreW - 28, 20, tierBg);
  c.text(data.tierLabel, scoreX + 22, 643, 8.8, tierFg, true);

  // 3. Horizontal Bar Graph Comparing All Four Scoring Dimensions (y: 454..610)
  c.rect(MARGIN_X, 454, CONTENT_WIDTH, 156, "#FFFFFF", "#CBE0AF", 0.9);
  c.text(
    "SCORING DIMENSIONS COMPARISON",
    MARGIN_X + 14,
    592,
    9.5,
    "#08482D",
    true
  );
  c.text(
    "Weighted contribution across all 4 market dimensions (0 - 100 scale)",
    MARGIN_X + 14,
    579,
    7.8,
    "#5E5E61",
    false
  );
  c.line(MARGIN_X + 14, 572, MARGIN_X + CONTENT_WIDTH - 14, 572, "#DAE7C7", 0.7);

  const labelX = MARGIN_X + 14;
  const barX = MARGIN_X + 168;
  const barMaxW = 248;
  const valueX = barX + barMaxW + 14;

  data.dimensions.forEach((dim, idx) => {
    const rowY = 550 - idx * 28;
    const labelText = `${dim.label} (${dim.weightPct}%)`;
    c.text(labelText, labelX, rowY + 3, 8.8, "#101410", true);

    // Track
    c.rect(barX, rowY, barMaxW, 12, "#EEF4E6", "#DAE7C7", 0.5);
    if (dim.score !== null) {
      const clamped = Math.max(0, Math.min(100, dim.score));
      const fillW = Math.max(2, (clamped / 100) * barMaxW);
      c.rect(barX, rowY, fillW, 12, "#08482D");
    }

    const scoreStr = dim.score !== null ? `${dim.score}/100` : "N/A";
    const contribStr =
      dim.contribution !== null ? ` (+${dim.contribution})` : "";
    c.text(
      `${scoreStr}${contribStr}`,
      valueX,
      rowY + 3,
      8.3,
      dim.score !== null ? "#08482D" : "#5E5E61",
      dim.score !== null
    );
  });

  // 4. Key Market Insights (y: 266..440)
  c.rect(MARGIN_X, 266, CONTENT_WIDTH, 174, "#FFFFFF", "#CBE0AF", 0.9);
  c.text("KEY MARKET INSIGHTS", MARGIN_X + 14, 422, 9.5, "#08482D", true);
  c.line(MARGIN_X + 14, 415, MARGIN_X + CONTENT_WIDTH - 14, 415, "#DAE7C7", 0.7);

  data.insights.forEach((insight, idx) => {
    const boxY = 385 - idx * 24;
    c.rect(MARGIN_X + 14, boxY, CONTENT_WIDTH - 28, 20, "#FAFDF6", "#E3ECD7", 0.5);
    c.text(`${insight.label}:`, MARGIN_X + 22, boxY + 6.5, 8.2, "#08482D", true);
    const valLine =
      wrapText(insight.value, CONTENT_WIDTH - 180, 8.2, 1, false)[0] || "N/A";
    c.text(valLine, MARGIN_X + 150, boxY + 6.5, 8.2, "#101410", false);
  });

  // Executive Note line below KPI rows
  c.text("SUMMARY", MARGIN_X + 14, 297, 7.5, "#08482D", true);
  const noteLines = data.executiveNote
    ? wrapText(data.executiveNote, CONTENT_WIDTH - 28, 8.2, 2, false)
    : ["No executive summary available for this investigation."];
  noteLines.forEach((line, idx) => {
    c.text(line, MARGIN_X + 14, 285 - idx * 11, 8.2, "#5E5E61", false);
  });

  // 5. Strategic Recommendations (Max 3) (y: 66..252)
  c.rect(MARGIN_X, 66, CONTENT_WIDTH, 186, "#FFFFFF", "#08482D", 0.9);
  c.rect(MARGIN_X, 224, CONTENT_WIDTH, 28, "#DAE7C7");
  c.text(
    "STRATEGIC RECOMMENDATIONS (AI REPORT)",
    MARGIN_X + 14,
    234,
    9.2,
    "#08482D",
    true
  );
  c.text(
    data.recommendationsAvailable
      ? `Top ${data.recommendations.length} Actions`
      : "Unavailable",
    MARGIN_X + CONTENT_WIDTH - 86,
    234,
    8.2,
    "#08482D",
    true
  );

  if (data.recommendations.length === 0) {
    c.rect(MARGIN_X + 14, 158, CONTENT_WIDTH - 28, 46, "#FAFDF6", "#DAE7C7", 0.6);
    c.text(
      "N/A - AI strategic recommendations are not available for this research run.",
      MARGIN_X + 24,
      178,
      8.8,
      "#5E5E61",
      false
    );
  } else {
    data.recommendations.slice(0, 3).forEach((rec, idx) => {
      const slotTop = 212 - idx * 48;
      c.rect(MARGIN_X + 14, slotTop - 38, CONTENT_WIDTH - 28, 42, "#FAFDF6", "#E3ECD7", 0.5);
      // Numbered forest badge
      c.rect(MARGIN_X + 22, slotTop - 22, 16, 16, "#08482D");
      c.text(`${idx + 1}`, MARGIN_X + 27.5, slotTop - 17, 8.8, "#FFFFFF", true);

      const recLines = wrapText(rec, CONTENT_WIDTH - 76, 8.4, 3, false);
      recLines.forEach((line, lineIdx) => {
        c.text(line, MARGIN_X + 48, slotTop - 13 - lineIdx * 10.5, 8.4, "#101410", false);
      });
    });
  }

  // 6. Page Footer (y: 36..56)
  c.line(MARGIN_X, 52, MARGIN_X + CONTENT_WIDTH, 52, "#CBE0AF", 0.7);
  c.text(
    "RADAR AI - Generated strictly from verified research metrics and AI report evidence.",
    MARGIN_X,
    38,
    7.5,
    "#5E5E61",
    false
  );
  c.text("Page 1 of 1 (A4)", A4_WIDTH - MARGIN_X - 68, 38, 7.5, "#08482D", true);

  return buildSinglePagePdfBinary(c.toStream());
}

function slugifySegment(value: string): string {
  const cleaned = sanitizePdfText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "study";
}

export function buildPdfFilename(results: ResearchJobResults): string {
  const cat = slugifySegment(results?.input?.product_category || "market");
  const city = slugifySegment(results?.input?.target_city || "city");
  const idPart = slugifySegment((results?.research_id || "report").slice(0, 8));
  return `radar-ai-${cat}-${city}-${idPart}.pdf`;
}

export function downloadResearchPdf(
  results: ResearchJobResults,
  report: ReportResponse | null
): { filename: string; bytes: Uint8Array } {
  const bytes = generateResearchPdfBytes(results, report);
  const filename = buildPdfFilename(results);

  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("PDF download can only be triggered in a browser environment.");
  }

  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);

  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return { filename, bytes };
}
