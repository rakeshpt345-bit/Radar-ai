"use client";

import React from "react";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

interface OpportunityScoreGaugeProps {
  score: number | null | undefined;
  tier: string | null | undefined;
  confidence: number | null | undefined;
}

export function OpportunityScoreGauge({
  score,
  tier,
  confidence,
}: OpportunityScoreGaugeProps) {
  const hasScore = isFiniteNumber(score);
  const safeConfidence = isFiniteNumber(confidence)
    ? Math.max(0, Math.min(1, confidence))
    : 0;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const clamped = hasScore ? Math.max(0, Math.min(100, score)) : 0;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const strokeColor = !hasScore
    ? "#CBE0AF"
    : clamped >= 70
    ? "#08482D"
    : clamped >= 45
    ? "#d97706"
    : "#dc2626";

  const tierLabel =
    tier === "high"
      ? "High Opportunity"
      : tier === "moderate"
      ? "Moderate Opportunity"
      : tier === "low"
      ? "Low Opportunity"
      : "Insufficient Data";

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#08482D]/12 bg-[#F5F8EF]/80 p-4 text-center">
      <div className="relative flex h-32 w-32 items-center justify-center">
        <svg viewBox="0 0 128 128" className="h-32 w-32 -rotate-90">
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke="#DAE7C7"
            strokeWidth="10"
          />
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-bold text-[#101410]">
            {hasScore ? score : "—"}
          </span>
          <span className="text-[11px] font-medium text-[#5E5E61]">
            {hasScore ? "out of 100" : "No score"}
          </span>
        </div>
      </div>

      <span className="mt-2 inline-flex items-center rounded-full border border-[#08482D]/15 bg-white px-3 py-0.5 text-xs font-semibold text-[#08482D]">
        {tierLabel}
      </span>
      <p className="mt-1 text-[11px] text-[#5E5E61]">
        Confidence: {Math.round(safeConfidence * 100)}%
      </p>
    </div>
  );
}

export interface BarDatum {
  label: string;
  value: number;
  max?: number;
  hint?: string;
  colorClass?: string;
}

export function HorizontalBarChart({
  data,
  unit = "",
}: {
  data: BarDatum[];
  unit?: string;
}) {
  const safeData = data.filter((item) => isFiniteNumber(item.value));
  if (safeData.length === 0) return null;

  const globalMax = Math.max(
    ...safeData.map((item) =>
      isFiniteNumber(item.max) && item.max > 0 ? item.max : item.value
    ),
    1
  );

  return (
    <div className="space-y-3">
      {safeData.map((item) => {
        const cap =
          isFiniteNumber(item.max) && item.max > 0 ? item.max : globalMax;
        const pct = Math.max(0, Math.min(100, (item.value / cap) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-[#101410]">
                {item.label}
              </span>
              <span className="shrink-0 font-semibold text-[#101410]">
                {item.value}
                {unit}
                {item.hint ? (
                  <span className="ml-1.5 font-normal text-[#5E5E61]">
                    ({item.hint})
                  </span>
                ) : null}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#DAE7C7]/60">
              <div
                className={`h-full rounded-full transition-all ${
                  item.colorClass || "bg-[#08482D]"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface TrendPoint {
  label: string;
  value: number;
}

export function TrendLineChart({ points }: { points: TrendPoint[] }) {
  const safePoints = points.filter(
    (p) => Boolean(p.label) && isFiniteNumber(p.value)
  );
  if (safePoints.length < 2) return null;

  const width = 480;
  const height = 160;
  const padX = 24;
  const padY = 20;
  const values = safePoints.map((p) => p.value);
  const minVal = Math.min(...values, 0);
  const maxVal = Math.max(...values, 100);
  const span = Math.max(1, maxVal - minVal);

  const coords = safePoints.map((point, index) => {
    const x =
      padX + (index / (safePoints.length - 1)) * (width - padX * 2);
    const y =
      height -
      padY -
      ((point.value - minVal) / span) * (height - padY * 2);
    return { x, y, ...point };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");
  const area = `${padX},${height - padY} ${polyline} ${
    coords[coords.length - 1].x
  },${height - padY}`;

  return (
    <div className="w-full overflow-hidden rounded-2xl border border-[#08482D]/12 bg-[#FAFDF6] p-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-40 w-full"
        role="img"
        aria-label="Search interest trend chart"
      >
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="#DAE7C7"
          strokeWidth="1.2"
        />
        <polygon points={area} fill="rgba(8, 72, 45, 0.12)" />
        <polyline
          fill="none"
          stroke="#08482D"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polyline}
        />
        {coords.map((c, idx) => (
          <g key={`${c.label}-${idx}`}>
            <circle cx={c.x} cy={c.y} r="3.5" fill="#08482D" />
            <title>{`${c.label}: ${c.value}`}</title>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex justify-between px-2 text-[11px] text-[#5E5E61]">
        <span>{safePoints[0].label}</span>
        <span>{safePoints[safePoints.length - 1].label}</span>
      </div>
    </div>
  );
}
