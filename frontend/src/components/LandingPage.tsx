"use client";

import React, { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getStoredToken } from "@/lib/api";

interface ShowcaseCard {
  id: string;
  tag: string;
  metric: string;
  unit?: string;
  title: string;
  city: string;
  detail: string;
  tone: "forest" | "mint" | "cream" | "sage";
}

const SHOWCASE_CARDS: ShowcaseCard[] = [
  {
    id: "score",
    tag: "Opportunity Score",
    metric: "84",
    unit: "/100",
    title: "Specialty Cold Brew",
    city: "Jaipur · High Tier",
    detail: "Low mid-tier saturation + rising demand",
    tone: "forest",
  },
  {
    id: "map",
    tag: "Satellite Pins",
    metric: "29",
    title: "Verified Competitors",
    city: "C-Scheme & MI Road",
    detail: "Target-city geo-filtered coordinates",
    tone: "mint",
  },
  {
    id: "blinkit",
    tag: "Quick Commerce",
    metric: "₹185",
    title: "Median SKU Price",
    city: "Blinkit vs Instamart",
    detail: "18 active listings tracked live",
    tone: "cream",
  },
  {
    id: "pain",
    tag: "Pain Mining",
    metric: "1–2★",
    title: "True Negative Only",
    city: "3★ Neutral Excluded",
    detail: "Spill-prone lids & 35m delivery complaints",
    tone: "sage",
  },
  {
    id: "trends",
    tag: "Search Pulse",
    metric: "+42%",
    title: "Category Demand",
    city: "90-Day Interest Curve",
    detail: "Verified Trends + buyer-intent queries",
    tone: "cream",
  },
  {
    id: "gaps",
    tag: "Stockout Signal",
    metric: "6 SKUs",
    title: "Supply Availability Gap",
    city: "Bengaluru · Indiranagar",
    detail: "Top sugar-free variants frequently OOS",
    tone: "forest",
  },
  {
    id: "rating",
    tag: "Local Quality",
    metric: "4.1★",
    title: "Weighted Avg Rating",
    city: "1,420 Verified Reviews",
    detail: "Beatable incumbent quality benchmark",
    tone: "mint",
  },
  {
    id: "weights",
    tag: "Score Engine",
    metric: "4x",
    title: "Transparent Weights",
    city: "Demand · Supply · Pain",
    detail: "Zero black-box or fabricated scores",
    tone: "sage",
  },
  {
    id: "playbook",
    tag: "AI Synthesis",
    metric: "8",
    title: "GTM Report Sections",
    city: "Evidence-Grounded LLM",
    detail: "Numeric consistency checked post-run",
    tone: "cream",
  },
  {
    id: "launch",
    tag: "Audience Fit",
    metric: "30s",
    title: "City-Level Brief",
    city: "Zero Guessing Required",
    detail: "From category prompt to full audit",
    tone: "forest",
  },
];

const PIPELINE_MODULES = [
  {
    badge: "01 · Demand Intelligence",
    title: "Search Trends & Intent",
    description:
      "Tracks Google Trends interest trajectories and flags estimated SERP proxies transparently whenever primary trends are sparse.",
  },
  {
    badge: "02 · Satellite Map",
    title: "Hyperlocal Competitor Pins",
    description:
      "Plots verified Google Maps competitors on free Esri Satellite Imagery, rejects out-of-city leaks, and separates overlapping coordinates.",
  },
  {
    badge: "03 · Product Catalogs",
    title: "Blinkit & Instamart Pricing",
    description:
      "Compares quick-commerce SKUs, pack sizes, and stockouts across platforms using strict INR and null-safe metric aggregation.",
  },
  {
    badge: "04 · Review Sentiment",
    title: "Neutral-Safe Pain Mining",
    description:
      "Separates 1–2★ negative complaints from 3★ neutral and 4–5★ positive feedback so pain-point scores stay razor-accurate.",
  },
  {
    badge: "05 · Scoring Engine",
    title: "0–100 Opportunity Score",
    description:
      "Combines Demand, Competition, Availability, and Pain Points with configurable weights, confidence tracking, and sufficiency gates.",
  },
  {
    badge: "06 · AI Playbook",
    title: "Grounded 8-Section Report",
    description:
      "Synthesizes positioning, pricing bands, and risks constrained strictly to deterministic backend evidence.",
  },
];

function buildRoundedQuadPath(pts: [number, number][], radius: number): string {
  const segs: string[] = [];
  for (let i = 0; i < 4; i++) {
    const prev = pts[(i + 3) % 4];
    const curr = pts[i];
    const next = pts[(i + 1) % 4];

    const dxIn = curr[0] - prev[0];
    const dyIn = curr[1] - prev[1];
    const lenIn = Math.hypot(dxIn, dyIn) || 1;

    const dxOut = next[0] - curr[0];
    const dyOut = next[1] - curr[1];
    const lenOut = Math.hypot(dxOut, dyOut) || 1;

    const r = Math.min(radius, lenIn * 0.45, lenOut * 0.45);

    const ax = curr[0] - (dxIn / lenIn) * r;
    const ay = curr[1] - (dyIn / lenIn) * r;
    const bx = curr[0] + (dxOut / lenOut) * r;
    const by = curr[1] + (dyOut / lenOut) * r;

    if (i === 0) {
      segs.push(`M${ax.toFixed(2)},${ay.toFixed(2)}`);
    } else {
      segs.push(`L${ax.toFixed(2)},${ay.toFixed(2)}`);
    }
    segs.push(
      `Q${curr[0].toFixed(2)},${curr[1].toFixed(2)} ${bx.toFixed(2)},${by.toFixed(
        2
      )}`
    );
  }
  segs.push("Z");
  return `path('${segs.join(" ")}')`;
}

function cardToneClasses(tone: ShowcaseCard["tone"]): {
  bg: string;
  tag: string;
  title: string;
  sub: string;
  pillBg: string;
  pillText: string;
  badgeBg: string;
} {
  switch (tone) {
    case "forest":
      return {
        bg: "bg-[#08482D] text-white",
        tag: "text-[#DAE7C7]",
        title: "text-white",
        sub: "text-[#DAE7C7]/85",
        pillBg: "bg-white/15 border-white/25",
        pillText: "text-white",
        badgeBg: "bg-white/20 border-white/30 text-white",
      };
    case "mint":
      return {
        bg: "bg-[#DAE7C7] text-[#101410]",
        tag: "text-[#08482D]",
        title: "text-[#101410]",
        sub: "text-[#08482D]/80",
        pillBg: "bg-[#08482D]/10 border-[#08482D]/15",
        pillText: "text-[#08482D]",
        badgeBg: "bg-white/60 border-[#08482D]/15 text-[#08482D]",
      };
    case "sage":
      return {
        bg: "bg-[#CBE0AF] text-[#101410]",
        tag: "text-[#08482D]",
        title: "text-[#101410]",
        sub: "text-[#101410]/70",
        pillBg: "bg-[#08482D] border-[#08482D]",
        pillText: "text-white",
        badgeBg: "bg-white/65 border-[#08482D]/15 text-[#08482D]",
      };
    case "cream":
    default:
      return {
        bg: "bg-white text-[#101410] border border-[#08482D]/12",
        tag: "text-[#08482D]",
        title: "text-[#101410]",
        sub: "text-[#5E5E61]",
        pillBg: "bg-[#DAE7C7] border-[#08482D]/15",
        pillText: "text-[#08482D]",
        badgeBg: "bg-[#F5F8EF] border-[#08482D]/15 text-[#08482D]",
      };
  }
}

export function RadarLogoMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M20.5 3.5C12.2 3.5 5.6 8.3 4.2 15.9C3.9 17.6 4.1 19.3 4.6 20.7C6.1 20.9 7.8 20.8 9.6 20.3C16.8 18.4 20.8 11.9 20.5 3.5Z"
        fill="#08482D"
      />
      <path
        d="M4.6 20.7C7.6 15.6 12.1 11.3 17.4 8.2"
        stroke="#F5F8EF"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="15.2" cy="9.5" r="1.4" fill="#DAE7C7" />
    </svg>
  );
}

export function LandingPage() {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const [hasSession, setHasSession] = useState(false);

  const [quickCategory, setQuickCategory] = useState("");
  const [quickCity, setQuickCity] = useState("");
  const [quickAudience, setQuickAudience] = useState("");

  useEffect(() => {
    setHasSession(Boolean(getStoredToken()));
  }, []);

  // Curved perspective infinite drag + auto-scroll stage matching reference motion
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const cardCount = SHOWCASE_CARDS.length;
    const pitch = 216;
    const totalSpan = cardCount * pitch;
    const autoSpeed = -44;

    let scrollOffset = 0;
    let velocity = 0;
    let isDragging = false;
    let dragPointerId: number | null = null;
    let lastPointerX = 0;
    let lastMoveTime = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const getMetrics = () => {
      const stageWidth = stage.clientWidth || window.innerWidth;
      const stageHeight = stage.clientHeight || 390;
      const isMobile = window.innerWidth <= 820;
      if (isMobile) {
        const uPx = Math.max(0.55, stageWidth / 640);
        return {
          isMobile: true,
          uPx,
          centerX: stageWidth / 2 / uPx,
          baseY: stageHeight / 2 / uPx,
          scaleY: 0.78,
        };
      }
      const uPx = Math.min(stageWidth / 1440, 1.05);
      return {
        isMobile: false,
        uPx,
        centerX: stageWidth / 2 / uPx,
        baseY: stageHeight / 2 / uPx,
        scaleY: 1,
      };
    };

    const wrapOffset = (val: number) => {
      let t = ((val % totalSpan) + totalSpan) % totalSpan;
      if (t >= totalSpan / 2) t -= totalSpan;
      return t;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      isDragging = true;
      dragPointerId = e.pointerId;
      lastPointerX = e.clientX;
      lastMoveTime = performance.now();
      velocity = 0;
      stage.classList.add("cursor-grabbing");
      stage.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging || e.pointerId !== dragPointerId) return;
      const { uPx } = getMetrics();
      const now = performance.now();
      const dxU = (e.clientX - lastPointerX) / (uPx || 1);
      const dt = Math.max((now - lastMoveTime) / 1000, 0.001);

      scrollOffset += dxU;
      velocity = velocity * 0.35 + (dxU / dt) * 0.65;

      lastPointerX = e.clientX;
      lastMoveTime = now;
    };

    const endDrag = (e: PointerEvent) => {
      if (!isDragging || e.pointerId !== dragPointerId) return;
      isDragging = false;
      dragPointerId = null;
      stage.classList.remove("cursor-grabbing");
    };

    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);

    const renderFrame = (now: number) => {
      const dt = Math.min(Math.max((now - lastTs) / 1000, 0), 0.1);
      lastTs = now;

      if (!isDragging) {
        velocity *= Math.pow(0.05, dt);
        if (Math.abs(velocity) < 0.5) velocity = 0;
        const speed = reducedMotion ? 0 : autoSpeed;
        scrollOffset += (speed + velocity) * dt;
      }

      const { isMobile, uPx, centerX, baseY, scaleY } = getMetrics();
      const normDiv = isMobile ? 420 : 706;
      const cornerRadiusPx = (isMobile ? 12 : 16) * uPx;

      for (let i = 0; i < cardCount; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;

        const t = wrapOffset(i * pitch + scrollOffset);
        const x = centerX + t * (1 + 0.083 * Math.pow(t / normDiv, 2));
        const d = Math.abs(x - centerX) / normDiv;

        const w = 186 + 46 * d * d;
        const cy = baseY - (isMobile ? 6 : 12) * d * d;

        const xL = x - w / 2;
        const xR = x + w / 2;
        const qL = Math.abs(xL - centerX) / normDiv;
        const qR = Math.abs(xR - centerX) / normDiv;

        const hL = (264 + 88 * Math.pow(qL, 2.6)) * scaleY;
        const hR = (264 + 88 * Math.pow(qR, 2.6)) * scaleY;
        const maxH = Math.max(hL, hR);
        const topY = cy - maxH / 2;

        const wPx = w * uPx;
        const hPx = maxH * uPx;
        const xPx = xL * uPx;
        const yPx = topY * uPx;

        el.style.width = `${wPx.toFixed(2)}px`;
        el.style.height = `${hPx.toFixed(2)}px`;
        el.style.transform = `translate3d(${xPx.toFixed(2)}px, ${yPx.toFixed(
          2
        )}px, 0)`;

        const tlY = ((maxH - hL) / 2) * uPx;
        const trY = ((maxH - hR) / 2) * uPx;
        const brY = ((maxH + hR) / 2) * uPx;
        const blY = ((maxH + hL) / 2) * uPx;

        el.style.clipPath = buildRoundedQuadPath(
          [
            [0, tlY],
            [wPx, trY],
            [wPx, brY],
            [0, blY],
          ],
          cornerRadiusPx
        );
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerup", endDrag);
      stage.removeEventListener("pointercancel", endDrag);
    };
  }, []);

  function handleQuickLaunch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (quickCategory.trim()) params.set("category", quickCategory.trim());
    if (quickCity.trim()) params.set("city", quickCity.trim());
    if (quickAudience.trim()) params.set("audience", quickAudience.trim());
    const qs = params.toString();
    router.push(qs ? `/research?${qs}` : "/research");
  }

  return (
    <div id="top" className="min-h-screen overflow-x-hidden bg-[#F5F8EF] text-[#101410]">
      {/* Sticky Editorial Topbar */}
      <header className="sticky top-0 z-30 border-b border-[#08482D]/10 bg-[#F5F8EF]/90 backdrop-blur-md">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-[#101410]"
          >
            <RadarLogoMark className="h-6 w-6 shrink-0" />
            <span>RADAR AI</span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-8 text-[15px] font-normal tracking-tight text-[#101410] md:flex"
          >
            <a href="#signals" className="transition hover:text-[#08482D]">
              Signals
            </a>
            <a href="#map-feature" className="transition hover:text-[#08482D]">
              Satellite Map
            </a>
            <a href="#workflow" className="transition hover:text-[#08482D]">
              Workflow
            </a>
            <a href="#launch" className="transition hover:text-[#08482D]">
              Quick Start
            </a>
            <Link href="/results" className="transition hover:text-[#08482D]">
              Dashboard
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            {hasSession ? (
              <>
                <Link
                  href="/results"
                  className="hidden rounded-full bg-white px-5 py-2.5 text-sm font-medium text-[#101410] shadow-xs transition hover:-translate-y-0.5 hover:bg-[#FAFDF6] sm:inline-flex"
                >
                  Results
                </Link>
                <Link
                  href="/research"
                  className="inline-flex rounded-full bg-[#08482D] px-5 py-2.5 text-sm font-medium text-white transition hover:-translate-y-0.5 hover:bg-[#063A24]"
                >
                  New Research
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/research?auth=login"
                  className="hidden rounded-full bg-white px-5 py-2.5 text-sm font-medium text-[#101410] shadow-xs transition hover:-translate-y-0.5 hover:bg-[#FAFDF6] sm:inline-flex"
                >
                  Log in
                </Link>
                <Link
                  href="/research?auth=register"
                  className="inline-flex rounded-full bg-[#08482D] px-5 py-2.5 text-sm font-medium text-white transition hover:-translate-y-0.5 hover:bg-[#063A24]"
                >
                  Start Free
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Stage */}
      <main>
        <section className="relative mx-auto max-w-[1440px] px-4 pt-8 pb-16 sm:pt-12 sm:pb-20">
          <div className="relative mx-auto flex max-w-4xl flex-col items-center text-center">
            {/* Mint Hero Badge */}
            <div className="inline-flex items-center rounded-full bg-[#DAE7C7] px-5 py-1.5 text-sm font-medium tracking-tight text-[#08482D] sm:text-base">
              City-level product &amp; competitor intelligence
            </div>

            {/* Tight Display Headline */}
            <h1 className="mt-6 font-display text-[clamp(2.6rem,6.5vw,5.4rem)] leading-[0.98] font-bold tracking-[-0.035em] text-[#101410]">
              <span className="block">Spot Winning Markets</span>
              <span className="block tracking-[-0.024em]">
                with Hyperlocal Signals
              </span>
            </h1>

            {/* Subtitle + Hand-drawn // doodle */}
            <div className="relative mt-6 max-w-2xl">
              <svg
                className="pointer-events-none absolute -top-3 -left-16 hidden h-11 w-11 lg:block"
                viewBox="0 0 44 44"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M17 7C13.5 16.5 10.5 26 7.5 36.5"
                  stroke="#08482D"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d="M31 8.5C27.2 18 24.2 27.5 21 37.5"
                  stroke="#08482D"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              </svg>

              <p className="text-base leading-relaxed text-[#5E5E61] sm:text-xl sm:leading-8">
                Turn raw local searches, Blinkit &amp; Instamart pricing, real
                1–2★ customer reviews, and satellite maps into clear{" "}
                <span className="font-medium text-[#101410]">0–100</span>{" "}
                launch opportunities.
              </p>
            </div>

            {/* Handwritten Note + Curved Arrow into Carousel (Desktop) */}
            <div className="pointer-events-none absolute top-44 -right-6 hidden flex-col items-center lg:flex xl:-right-16">
              <span className="font-hand rotate-[14deg] text-center text-[28px] leading-[0.95] text-[#08482D]">
                Live signals
                <br />
                per city
              </span>
              <svg
                className="mt-1 h-28 w-24 overflow-visible"
                viewBox="0 0 108 136"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M66 6C82 32 82 68 58 96C44 112 28 120 14 126"
                  stroke="#08482D"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <path
                  d="M25 114L12.5 126.5L29 129.5"
                  stroke="#08482D"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>

          {/* Interactive Curved Perspective Card Strip */}
          <div className="relative -mx-4 mt-8 overflow-hidden sm:mt-10">
            <div
              ref={stageRef}
              aria-label="Interactive hyperlocal market intelligence preview strip"
              className="relative h-[270px] w-full cursor-grab select-none touch-pan-y sm:h-[385px]"
            >
              {SHOWCASE_CARDS.map((card, index) => {
                const palette = cardToneClasses(card.tone);
                return (
                  <article
                    key={card.id}
                    ref={(el) => {
                      cardRefs.current[index] = el;
                    }}
                    className={`absolute top-0 left-0 flex flex-col justify-between overflow-hidden p-4 shadow-sm will-change-transform sm:p-5 ${palette.bg}`}
                    style={{
                      width: "210px",
                      height: "280px",
                      transform: `translate3d(${index * 224}px, 24px, 0)`,
                      borderRadius: "18px",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${palette.pillBg} ${palette.pillText}`}
                      >
                        {card.tag}
                      </span>
                    </div>

                    <div className="my-auto pt-2">
                      <div className="flex items-baseline gap-0.5 font-display text-4xl font-bold tracking-tight sm:text-5xl">
                        <span>{card.metric}</span>
                        {card.unit && (
                          <span className={`text-base font-medium ${palette.sub}`}>
                            {card.unit}
                          </span>
                        )}
                      </div>
                      <h2
                        className={`mt-2 font-display text-base leading-snug font-bold sm:text-lg ${palette.title}`}
                      >
                        {card.title}
                      </h2>
                      <p className={`mt-0.5 text-xs font-medium ${palette.tag}`}>
                        {card.city}
                      </p>
                      <p className={`mt-2 text-xs leading-relaxed ${palette.sub}`}>
                        {card.detail}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <div
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-xs ${palette.badgeBg}`}
                      >
                        <svg
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        >
                          <path
                            d="M4 12L12 4M12 4H6.5M12 4V9.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </div>
                      <span className={`text-[10px] font-medium ${palette.sub}`}>
                        Drag strip
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Signature Dashed CTA Ring + Handwritten Arrow */}
          <div className="relative mt-6 flex flex-col items-center justify-center sm:mt-8">
            <div className="relative inline-flex items-center justify-center">
              <div className="pointer-events-none absolute -bottom-1 -left-36 hidden items-center gap-2 sm:flex">
                <span className="font-hand rotate-[16deg] text-2xl text-[#08482D]">
                  Zero guesswork
                </span>
                <svg
                  className="h-8 w-12 overflow-visible"
                  viewBox="0 0 48 34"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M5 24C16 24 27 21 38 14"
                    stroke="#08482D"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                  />
                  <path
                    d="M28 11.5L39.5 13.5L34 24"
                    stroke="#08482D"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              <div className="rounded-full border-[1.5px] border-dashed border-[#08482D]/45 p-2">
                <Link
                  href="/research"
                  className="inline-flex h-14 items-center justify-center gap-2 rounded-full bg-[#08482D] px-8 text-base font-medium tracking-tight text-white transition hover:scale-[1.025] hover:bg-[#063A24] active:scale-[0.985]"
                >
                  <span>Start Market Research</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </div>

            <span className="font-hand mt-2 rotate-[5deg] text-xl text-[#08482D] sm:hidden">
              Free satellite map included
            </span>
          </div>
        </section>

        {/* Quick-Launch Bar */}
        <section id="launch" className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
          <div className="rounded-[28px] border border-[#08482D]/12 bg-white p-6 shadow-xs sm:p-8">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div>
                <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-1 text-xs font-semibold text-[#08482D]">
                  Instant Research Brief
                </span>
                <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#101410] sm:text-3xl">
                  Launch a study in one click
                </h2>
              </div>
              <p className="text-sm text-[#5E5E61]">
                Pre-fill your target city &amp; category and open the research
                workspace.
              </p>
            </div>

            <form
              onSubmit={handleQuickLaunch}
              className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-4"
            >
              <input
                type="text"
                value={quickCategory}
                onChange={(e) => setQuickCategory(e.target.value)}
                placeholder="Product (e.g., Specialty Coffee)"
                aria-label="Product Category"
                className="rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 px-4 py-3.5 text-sm text-[#101410] placeholder:text-[#5E5E61]/70 focus:border-[#08482D] focus:bg-white focus:outline-none"
              />
              <input
                type="text"
                value={quickCity}
                onChange={(e) => setQuickCity(e.target.value)}
                placeholder="City (e.g., Jaipur)"
                aria-label="Target City"
                className="rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 px-4 py-3.5 text-sm text-[#101410] placeholder:text-[#5E5E61]/70 focus:border-[#08482D] focus:bg-white focus:outline-none"
              />
              <input
                type="text"
                value={quickAudience}
                onChange={(e) => setQuickAudience(e.target.value)}
                placeholder="Audience (e.g., Remote workers)"
                aria-label="Target Audience"
                className="rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 px-4 py-3.5 text-sm text-[#101410] placeholder:text-[#5E5E61]/70 focus:border-[#08482D] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded-full bg-[#08482D] px-6 py-3.5 text-sm font-medium text-white transition hover:bg-[#063A24]"
              >
                Open Workspace →
              </button>
            </form>
          </div>
        </section>

        {/* 6 Intelligence Engines */}
        <section id="signals" className="mx-auto max-w-6xl px-4 py-14 sm:px-8">
          <div className="max-w-2xl">
            <span className="inline-flex rounded-full bg-[#DAE7C7] px-3.5 py-1 text-xs font-semibold text-[#08482D]">
              Research Pipeline
            </span>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#101410] sm:text-4xl">
              Six deterministic market lenses—zero hallucinated metrics
            </h2>
            <p className="mt-3 text-base text-[#5E5E61]">
              Every module enforces null-safe calculations, strict target-city
              filtering, and clear unavailability states when an upstream source
              is empty.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {PIPELINE_MODULES.map((mod) => (
              <article
                key={mod.badge}
                className="rounded-[24px] border border-[#08482D]/10 bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#08482D]/25"
              >
                <span className="inline-flex rounded-full bg-[#F5F8EF] px-3 py-1 text-xs font-semibold text-[#08482D]">
                  {mod.badge}
                </span>
                <h3 className="mt-4 font-display text-lg font-bold text-[#101410]">
                  {mod.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5E5E61]">
                  {mod.description}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Satellite Map Feature Spotlight */}
        <section
          id="map-feature"
          className="mx-auto max-w-6xl px-4 py-10 sm:px-8"
        >
          <div className="grid grid-cols-1 items-center gap-8 rounded-[32px] bg-[#08482D] p-7 text-white sm:p-12 lg:grid-cols-2">
            <div>
              <span className="inline-flex rounded-full bg-[#DAE7C7] px-3.5 py-1 text-xs font-semibold text-[#08482D]">
                Free Satellite Explorer
              </span>
              <h2 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Interactive competitor satellite maps without paid API bills
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#DAE7C7]/90 sm:text-base">
                Every verified competitor in your target city renders on high-resolution
                Esri World Imagery with bidirectional card-to-pin highlighting,
                overlap offsets, and click-to-inspect Google ratings.
              </p>

              <ul className="mt-6 space-y-2.5 text-sm text-[#F5F8EF]">
                <li className="flex items-center gap-2.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-[#CBE0AF]" />
                  Satellite + Labels, Pure Satellite &amp; Street Map modes
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-[#CBE0AF]" />
                  Strict city geo-validation blocks out-of-area false pins
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-[#CBE0AF]" />
                  Optional Google Maps API enhancement if you ever add a key
                </li>
              </ul>

              <div className="mt-7">
                <Link
                  href="/research"
                  className="inline-flex rounded-full bg-[#DAE7C7] px-6 py-3 text-sm font-semibold text-[#08482D] transition hover:bg-white"
                >
                  Map Your City Competitors →
                </Link>
              </div>
            </div>

            {/* Clean Thematic Satellite Map Illustration */}
            <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#063A24] p-5">
              <div className="flex items-center justify-between border-b border-white/10 pb-3 text-xs text-[#DAE7C7]">
                <span className="font-semibold tracking-wide uppercase">
                  Satellite View · Jaipur
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5">
                  20 mapped pins
                </span>
              </div>

              <div className="relative mt-4 h-60 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#0D5C3B] via-[#09472D] to-[#042A1B]">
                {/* Grid overlays suggesting satellite tiles */}
                <div
                  className="absolute inset-0 opacity-20"
                  style={{
                    backgroundImage:
                      "linear-gradient(to right, #DAE7C7 1px, transparent 1px), linear-gradient(to bottom, #DAE7C7 1px, transparent 1px)",
                    backgroundSize: "36px 36px",
                  }}
                />
                {/* Sample pins */}
                <div className="absolute top-12 left-16 flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#101410] shadow-md">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#08482D]" />
                  C-Scheme · ★ 4.6
                </div>
                <div className="absolute top-28 right-10 flex items-center gap-1.5 rounded-full bg-[#DAE7C7] px-2.5 py-1 text-[11px] font-semibold text-[#08482D] shadow-md">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#08482D]" />
                  Malviya Nagar · ★ 4.2
                </div>
                <div className="absolute bottom-8 left-1/3 flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#101410] shadow-md">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  MI Road Cluster (3)
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow */}
        <section id="workflow" className="mx-auto max-w-6xl px-4 py-14 sm:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="inline-flex rounded-full bg-[#DAE7C7] px-3.5 py-1 text-xs font-semibold text-[#08482D]">
                How It Works
              </span>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#101410]">
                From question to city intelligence in 3 steps
              </h2>
            </div>
            <Link
              href="/research"
              className="w-fit rounded-full bg-[#08482D] px-6 py-2.5 text-sm font-medium text-white transition hover:bg-[#063A24]"
            >
              Get Started →
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                step: "Step 01",
                title: "Define Target Scope",
                body: "Enter product category, city, and audience segment—no complex setup or manual scrapers.",
              },
              {
                step: "Step 02",
                title: "Pipeline Normalizes Signals",
                body: "Demand trends, local maps, Blinkit/Instamart catalogs, and 1–2★ complaints run and validate automatically.",
              },
              {
                step: "Step 03",
                title: "Explore Score, Map & Brief",
                body: "Inspect your 0–100 score gauge, click satellite pins, and review your evidence-grounded AI report.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-[24px] border border-[#08482D]/10 bg-white p-6"
              >
                <p className="font-hand text-2xl font-semibold text-[#08482D]">
                  {item.step}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-[#101410]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5E5E61]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Editorial Footer */}
      <footer className="border-t border-[#08482D]/12 bg-[#FAFDF6] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm text-[#5E5E61] sm:flex-row sm:px-8">
          <div className="flex items-center gap-2 font-display font-bold text-[#101410]">
            <RadarLogoMark className="h-5 w-5" />
            <span>RADAR AI</span>
          </div>
          <p>Hyperlocal Market Research &amp; Opportunity Intelligence</p>
          <div className="flex items-center gap-5 text-xs font-medium text-[#08482D]">
            <Link href="/research" className="hover:underline">
              New Research
            </Link>
            <Link href="/results" className="hover:underline">
              Dashboard
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
