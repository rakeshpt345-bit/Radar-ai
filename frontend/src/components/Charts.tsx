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
    ? "#cbd5e1"
    : clamped >= 70
    ? "#10b981"
    : clamped >= 45
    ? "#f59e0b"
    : "#ef4444";

  const tierLabel =
    tier === "high"
      ? "High Opportunity"
      : tier === "moderate"
      ? "Moderate Opportunity"
      : tier === "low"
      ? "Low Opportunity"
      : "Insufficient Data";

  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-center">
      <div className="relative flex h-32 w-32 items-center justify-center">
        <svg viewBox="0 0 128 128" className="h-32 w-32 -rotate-90">
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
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
          <span className="text-2xl font-bold text-slate-900">
            {hasScore ? score : "—"}
          </span>
          <span className="text-[11px] font-medium text-slate-500">
            {hasScore ? "out of 100" : "No score"}
          </span>
        </div>
      </div>

      <span className="mt-2 inline-flex items-center rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700">
        {tierLabel}
      </span>
      <p className="mt-1 text-[11px] text-slate-500">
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
              <span className="truncate font-medium text-slate-700">
                {item.label}
              </span>
              <span className="shrink-0 font-semibold text-slate-900">
                {item.value}
                {unit}
                {item.hint ? (
                  <span className="ml-1.5 font-normal text-slate-400">
                    ({item.hint})
                  </span>
                ) : null}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all ${
                  item.colorClass || "bg-indigo-600"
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
    <div className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-3">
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
          stroke="#e2e8f0"
          strokeWidth="1"
        />
        <polygon points={area} fill="rgba(79, 70, 229, 0.12)" />
        <polyline
          fill="none"
          stroke="#4f46e5"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polyline}
        />
        {coords.map((c, idx) => (
          <g key={`${c.label}-${idx}`}>
            <circle cx={c.x} cy={c.y} r="3.5" fill="#4f46e5" />
            <title>{`${c.label}: ${c.value}`}</title>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex justify-between px-2 text-[11px] text-slate-500">
        <span>{safePoints[0].label}</span>
        <span>{safePoints[safePoints.length - 1].label}</span>
      </div>
    </div>
  );
}
