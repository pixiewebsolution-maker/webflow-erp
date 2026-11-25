"use client";

import { LEAD_SOURCE_LABELS, type Compared, type DashboardSummary } from "@wtflo/shared";
import { ArrowDownRightIcon, ArrowUpRightIcon, TrendingUpIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { SOURCE_ICONS, useMoney } from "@/components/crm/bits";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------- Shared bits

/**
 * Card with a round bite out of its top-right corner (as in the design). The bite holds an arrow
 * link when `href` is given, otherwise a small icon.
 */
export function NotchCard({
  href,
  label,
  icon: Icon,
  highlight,
  className,
  children,
}: {
  href?: string;
  label?: string;
  icon?: LucideIcon;
  highlight?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const bubble = cn(
    "absolute top-0 right-0 flex size-8 items-center justify-center rounded-full",
    highlight ? "bg-highlight text-highlight-foreground" : "bg-card text-foreground ring-1 ring-border/70",
  );
  return (
    <div
      className={cn(
        "group/notch relative",
        // Cards that open a page pop up on hover: a small lift and scale with a soft shadow. The
        // shadow is a drop-shadow so it follows the notch. Entering has a slight overshoot, leaving
        // settles back without one. Reduced motion keeps only the shadow.
        href &&
          "transition-[transform,filter] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:ease-[cubic-bezier(0.34,1.3,0.64,1)] hover:drop-shadow-[0_14px_24px_rgb(16_24_40/0.12)] motion-safe:hover:-translate-y-1 motion-safe:hover:scale-[1.03] dark:hover:drop-shadow-[0_14px_24px_rgb(0_0_0/0.5)]",
      )}
    >
      <div
        className={cn(
          "relative flex h-full min-h-[132px] flex-col overflow-hidden rounded-2xl border p-5 [mask-image:radial-gradient(circle_25px_at_calc(100%-16px)_16px,transparent_24px,#000_24.5px)]",
          highlight
            ? "border-highlight bg-highlight text-highlight-foreground bg-[linear-gradient(rgb(255_255_255/0.07)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.07)_1px,transparent_1px)] bg-[size:22px_22px]"
            : "border-border/70 bg-card",
          className,
        )}
      >
        {children}
      </div>
      {href ? (
        <>
          {/* The whole card opens the page; the arrow stays the link for keyboard and screen readers. */}
          <Link href={href} tabIndex={-1} aria-hidden className="absolute inset-0 rounded-2xl" />
          <Link
            href={href}
            aria-label={label}
            className={cn(bubble, "transition-transform outline-none hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/40")}
          >
            <ArrowUpRightIcon className="size-4 transition-transform duration-300 group-hover/notch:translate-x-px group-hover/notch:-translate-y-px" />
          </Link>
        </>
      ) : Icon ? (
        <span className={cn(bubble, !highlight && "text-muted-foreground")} aria-hidden>
          <Icon className="size-4" />
        </span>
      ) : null}
    </div>
  );
}

/** "+12.5%" / "−3%" compared with the previous period. */
export function DeltaPill({ value, onDark }: { value: Compared; onDark?: boolean }) {
  const { current, previous } = value;
  const pct = previous === 0 ? (current > 0 ? null : 0) : ((current - previous) / previous) * 100;
  const up = pct === null || pct > 0;
  const flat = pct === 0;
  const text =
    pct === null ? "New" : flat ? "0%" : `${pct > 0 ? "+" : ""}${Math.abs(pct) >= 100 ? Math.round(pct) : pct.toFixed(1)}%`;
  const Icon = flat ? null : up ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
        onDark
          ? "bg-white/20 text-white"
          : flat
            ? "bg-muted text-muted-foreground"
            : up
              ? "bg-success-soft text-success"
              : "bg-destructive-soft text-destructive",
      )}
    >
      {Icon && <Icon className="size-3" />}
      {text}
    </span>
  );
}

export function CardTitleRow({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {children}
    </div>
  );
}

export function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn("flex flex-col gap-4 rounded-2xl border border-border/70 bg-card p-5", className)}>{children}</section>;
}

// ---------------------------------------------------------------- KPI row

export function KpiCard({
  title,
  value,
  compare,
  previousLabel,
  href,
  highlight,
  trend,
}: {
  title: string;
  value: string;
  compare: Compared;
  previousLabel: string;
  href: string;
  highlight?: boolean;
  /** Daily values: draws an area chart along the bottom (value moves up under the title). */
  trend?: number[];
}) {
  return (
    <NotchCard href={href} label={`Open ${title.toLowerCase()}`} highlight={highlight}>
      <span className={cn("pr-8 text-sm font-medium", highlight ? "text-highlight-foreground/90" : "text-foreground")}>{title}</span>
      <div className={cn("flex flex-wrap items-center gap-2", trend ? "relative z-10 pt-3" : "mt-auto pt-5")}>
        <span className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">{value}</span>
        <DeltaPill value={compare} onDark={highlight} />
      </div>
      {trend ? (
        <Sparkline points={trend} />
      ) : (
        <span className={cn("mt-2 text-xs", highlight ? "text-highlight-foreground/80" : "text-muted-foreground")}>
          {previousLabel}
        </span>
      )}
    </NotchCard>
  );
}

/** Small area chart of new leads per day, sitting at the bottom of a KPI card. */
export function Sparkline({ points }: { points: number[] }) {
  const gradientId = useId();
  if (points.length < 2) return null;
  const max = Math.max(1, ...points);
  const step = 100 / (points.length - 1);
  const coords = points.map((p, i) => [i * step, 38 - (p / max) * 32] as const);
  const line = coords.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-0 h-14 w-full" aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--chart-1)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--chart-1)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L100,40 L0,40 Z`} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke="var(--chart-1)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

// ---------------------------------------------------------------- Pipeline by stage

export function PipelineChart({ data }: { data: DashboardSummary }) {
  const money = useMoney();
  const [hover, setHover] = useState<string | null>(null);
  const stages = (data.pipeline?.stages ?? []).filter((s) => s.kind !== "LOST");
  const openCount = stages.filter((s) => s.kind === "OPEN").reduce((n, s) => n + s.count, 0);
  const max = Math.max(1, ...stages.map((s) => s.count));
  const biggest = stages.filter((s) => s.kind === "OPEN").reduce<(typeof stages)[number] | null>((b, s) => (!b || s.count > b.count ? s : b), null);

  return (
    <Panel>
      <div className="flex flex-col gap-1.5">
        <CardTitleRow title="Pipeline by stage">
          <Link href="/app/board" className="text-xs font-medium text-primary hover:underline">
            Open board
          </Link>
        </CardTitleRow>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full bg-primary-soft px-1.5 py-0.5 font-semibold text-primary tabular-nums">{openCount} open</span>
          <span className="text-muted-foreground">leads in {data.pipeline?.name ?? "your pipeline"}</span>
        </div>
      </div>

      {stages.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No pipeline yet.</p>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex h-52 flex-1 items-end gap-2.5" aria-hidden>
            {stages.map((s) => {
              const isWon = s.kind === "WON";
              const isTop = biggest?.id === s.id && s.count > 0;
              const h = Math.max(10, (s.count / max) * 100);
              return (
                <div
                  key={s.id}
                  className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                  onMouseEnter={() => setHover(s.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  {hover === s.id && (
                    <div className="absolute bottom-full z-10 mb-1 rounded-lg border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap shadow-pop">
                      <div className="font-medium">{s.name}</div>
                      <div className="text-muted-foreground tabular-nums">
                        {s.count} lead{s.count === 1 ? "" : "s"}
                        {s.value > 0 && ` · ${money(s.value, true)}`}
                      </div>
                    </div>
                  )}
                  <div
                    className={cn(
                      "relative flex w-full max-w-14 items-start justify-center rounded-xl pt-1.5 transition-opacity",
                      isWon
                        ? "bg-lime text-lime-foreground"
                        : isTop
                          ? "bg-[linear-gradient(180deg,var(--chart-1),color-mix(in_oklch,var(--chart-1),white_25%))] text-primary-foreground"
                          : "bg-[linear-gradient(180deg,var(--chart-soft),color-mix(in_oklch,var(--chart-soft),white_45%))] text-foreground",
                      hover && hover !== s.id && "opacity-60",
                    )}
                    style={{ height: `${h}%` }}
                  >
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                        isWon || isTop ? "bg-white/30" : "bg-card/70",
                      )}
                    >
                      {s.count}
                    </span>
                  </div>
                  <span className={cn("w-full truncate text-center text-[11px]", isTop ? "font-medium text-primary" : "text-muted-foreground")}>
                    {s.name}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="flex shrink-0 flex-col gap-3 sm:w-36 sm:items-end sm:text-right">
            {biggest && biggest.count > 0 && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground sm:flex-row-reverse">
                <TrendingUpIcon className="size-4 text-primary" />
                Most leads in {biggest.name}
              </span>
            )}
            <div className="flex flex-col">
              <span className="text-[28px] leading-tight font-semibold tracking-tight tabular-nums">
                {money(data.pipeline?.openValue ?? 0, true)}
              </span>
              <span className="text-xs text-muted-foreground">Open pipeline value</span>
            </div>
          </div>
        </div>
      )}
      <table className="sr-only">
        <caption>Leads by stage</caption>
        <tbody>
          {stages.map((s) => (
            <tr key={s.id}>
              <th scope="row">{s.name}</th>
              <td>{s.count} leads</td>
              <td>{money(s.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

// ---------------------------------------------------------------- Lead status gauge

const GAUGE_START = 135; // degrees, clockwise from 3 o'clock (bottom-left)
const GAUGE_SWEEP = 270;

function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const [x1, y1] = [cx + r * Math.cos(rad(from)), cy + r * Math.sin(rad(from))];
  const [x2, y2] = [cx + r * Math.cos(rad(to)), cy + r * Math.sin(rad(to))];
  return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

export function StatusGauge({ data }: { data: DashboardSummary }) {
  const { open, won, lost } = data.status;
  const total = open + won + lost;
  const segments = [
    { key: "won", label: "Won", value: won, color: "var(--lime)" },
    { key: "lost", label: "Lost", value: lost, color: "var(--chart-soft)" },
    { key: "open", label: "Open", value: open, color: "var(--chart-1)" },
  ];
  const gap = 7;
  let cursor = GAUGE_START;
  const arcs = segments
    .filter((s) => s.value > 0)
    .map((s, _i, shown) => {
      const span = (s.value / total) * GAUGE_SWEEP;
      const from = cursor + (shown.length > 1 ? gap / 2 : 0);
      const to = cursor + span - (shown.length > 1 ? gap / 2 : 0);
      cursor += span;
      return { ...s, d: arc(100, 100, 74, from, Math.max(from + 0.5, to)) };
    });

  return (
    <Panel>
      <CardTitleRow title="Lead status">
        <span className="text-xs text-muted-foreground">All time</span>
      </CardTitleRow>
      <div className="flex flex-1 flex-col items-center gap-6 sm:flex-row sm:justify-center">
        <div className="relative w-full max-w-[220px]">
          <svg viewBox="0 0 200 180" className="w-full" role="img" aria-label={`${total} leads: ${open} open, ${won} won, ${lost} lost`}>
            <path d={arc(100, 100, 74, GAUGE_START, GAUGE_START + GAUGE_SWEEP)} fill="none" stroke="var(--muted)" strokeWidth="22" strokeLinecap="round" />
            {arcs.map((a) => (
              <path key={a.key} d={a.d} fill="none" stroke={a.color} strokeWidth="22" strokeLinecap="round" />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pb-3">
            <span className="text-[30px] leading-none font-semibold tracking-tight tabular-nums">{total}</span>
            <span className="mt-1 text-xs text-muted-foreground">Total leads</span>
          </div>
        </div>
        <ul className="flex gap-6 sm:flex-col sm:gap-4">
          {[segments[2]!, segments[0]!, segments[1]!].map((s) => (
            <li key={s.key} className="flex flex-col">
              <span className="text-2xl leading-tight font-semibold tabular-nums">{s.value}</span>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="size-2 rounded-full" style={{ background: s.color }} />
                {s.label}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------- Top performers

export function TeamTable({ data }: { data: DashboardSummary }) {
  const money = useMoney();
  return (
    <Panel>
      <CardTitleRow title="Top performers">
        <span className="text-xs text-muted-foreground">Last {data.days} days</span>
      </CardTitleRow>
      <div className="overflow-hidden rounded-xl">
        <div className="grid grid-cols-[1fr_auto_6rem] gap-3 bg-muted/70 px-3 py-2 text-xs text-muted-foreground">
          <span>Member</span>
          <span>Won</span>
          <span className="text-right">Value</span>
        </div>
        {data.team.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">No team activity yet.</p>
        ) : (
          <ul className="divide-y">
            {data.team.map((t) => (
              <li key={t.userId} className="grid grid-cols-[1fr_auto_6rem] items-center gap-3 px-3 py-3">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                    {t.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0]?.toUpperCase())
                      .join("")}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{t.name}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {t.leads} new lead{t.leads === 1 ? "" : "s"}
                    </span>
                  </span>
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                    t.won > 0 ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
                  )}
                >
                  {t.won} won
                </span>
                <span className="text-right text-sm font-medium tabular-nums">{money(t.wonValue, true) || "—"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------- Leads by source

export function SourcesCard({ data }: { data: DashboardSummary }) {
  const total = data.sources.reduce((n, s) => n + s.count, 0);
  return (
    <Panel className="relative overflow-hidden">
      <CardTitleRow title="Leads by source" />
      <div className="relative flex flex-1 flex-col gap-5 sm:flex-row sm:items-stretch">
        {/* Dotted backdrop, like the map area in the design. */}
        <div
          className="pointer-events-none absolute inset-0 opacity-60 [background-image:radial-gradient(var(--chart-soft)_1.2px,transparent_1.3px)] [background-size:12px_12px] [mask-image:linear-gradient(90deg,#000_40%,transparent)]"
          aria-hidden
        />
        <div className="relative flex flex-col">
          <span className="text-[32px] leading-tight font-semibold tracking-tight text-primary tabular-nums">{data.newLeads.current}</span>
          <span className="text-xs text-muted-foreground">New leads in the last {data.days} days</span>
        </div>
        <ul className="relative flex min-w-0 flex-1 flex-col gap-2.5 rounded-xl border bg-card p-3.5 shadow-card sm:ml-auto sm:max-w-60">
          {data.sources.length === 0 ? (
            <li className="py-3 text-center text-xs text-muted-foreground">No new leads in this period.</li>
          ) : (
            data.sources.slice(0, 5).map((s) => {
              const Icon = SOURCE_ICONS[s.source];
              const pct = total ? Math.round((s.count / total) * 100) : 0;
              return (
                <li key={s.source} className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 text-xs">
                    <Icon className="size-3.5 text-muted-foreground" />
                    <span className="flex-1 truncate font-medium">{LEAD_SOURCE_LABELS[s.source]}</span>
                    <span className="text-muted-foreground tabular-nums">{pct}%</span>
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-chart-1" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </Panel>
  );
}
