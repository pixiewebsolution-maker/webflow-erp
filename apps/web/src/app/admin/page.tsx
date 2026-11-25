"use client";

import { formatInr, type AdminClient, type AdminOverview, type ClientStatus } from "@wtflo/shared";
import {
  BadgeCheckIcon,
  CalendarDaysIcon,
  GiftIcon,
  HourglassIcon,
  LockIcon,
  RepeatIcon,
  SearchIcon,
  TrendingUpIcon,
  WalletIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { formatDate, initialsOf } from "@/components/crm/bits";
import { CardTitleRow, NotchCard, Panel } from "@/components/dashboard/widgets";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Link from "next/link";
import {
  useAdminClient,
  useAdminClients,
  useAdminOverview,
  useDeleteFreeAccessInvite,
  useFreeAccessInvites,
  useGrantFreeAccess,
  useRemoveFreeAccess,
  useSetFreeAccess,
  useSetTrial,
} from "@/lib/billing-queries";
import { Segmented } from "@/components/ui/segmented";
import { useMe } from "@/lib/queries";
import { cn } from "@/lib/utils";

const STATUS: Record<ClientStatus, { label: string; className: string }> = {
  paying: { label: "Paying", className: "border-success/25 bg-success-soft text-success" },
  free: { label: "Free access", className: "border-lime/40 bg-lime/30 text-lime-foreground" },
  trial: { label: "Free trial", className: "border-primary/25 bg-primary-soft text-primary" },
  trial_ended: { label: "Trial ended", className: "border-border bg-muted text-muted-foreground" },
  past_due: { label: "Payment failed", className: "border-warning/30 bg-warning-soft text-warning" },
  halted: { label: "Payment stopped", className: "border-destructive/25 bg-destructive-soft text-destructive" },
  cancelled: { label: "Cancelled", className: "border-border bg-muted text-muted-foreground" },
};

const FILTERS: { key: string; label: string; match: (c: AdminClient) => boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "paying", label: "Paying", match: (c) => c.status === "paying" },
  { key: "free", label: "Free access", match: (c) => c.status === "free" },
  { key: "trial", label: "Free trial", match: (c) => c.status === "trial" },
  { key: "ended", label: "Trial ended", match: (c) => c.status === "trial_ended" },
  {
    key: "attention",
    label: "Needs attention",
    match: (c) => c.status === "past_due" || c.status === "halted" || c.status === "cancelled",
  },
];

const fmtDate = (iso: string | null) => (iso ? formatDate(iso) : "—");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function AdminPage() {
  const me = useMe();
  const overview = useAdminOverview();
  const clients = useAdminClients();
  const [openId, setOpenId] = useState<string | null>(null);

  if (me.data && !me.data.isPlatformAdmin) {
    return (
      <div className="flex flex-col items-start gap-3 py-12">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <Button asChild>
          <Link href="/app">Go to your workspace</Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Admin dashboard" description="Every agency on Wtflo: trials, plans, payments and revenue." />
      {overview.data ? <Kpis o={overview.data} /> : <Skeleton className="h-64 rounded-2xl" />}
      <div className="grid gap-5 lg:grid-cols-3">
        {overview.data ? (
          <>
            <RevenueChart o={overview.data} className="lg:col-span-2" />
            <PlanMix o={overview.data} />
          </>
        ) : (
          <Skeleton className="h-72 rounded-2xl lg:col-span-3" />
        )}
      </div>
      <FreeAccessPanel clients={clients.data ?? []} onOpen={setOpenId} />
      {clients.isError ? (
        <p className="text-sm text-muted-foreground">{clients.error.message}</p>
      ) : clients.data ? (
        <ClientsTable clients={clients.data} onOpen={setOpenId} />
      ) : (
        <Skeleton className="h-80 rounded-2xl" />
      )}
      <ClientSheet id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}

// ---------------------------------------------------------------- KPIs

/** The home dashboard's notched tiles; total revenue is the blue one. */
function Kpis({ o }: { o: AdminOverview }) {
  const conversion = Math.round(o.conversionRate * 100);
  const tiles: { label: string; value: string; note: string; icon: LucideIcon; highlight?: boolean; bar?: number }[] = [
    { label: "Total revenue", value: formatInr(o.totalRevenue), note: "All payments received", icon: WalletIcon, highlight: true },
    { label: "Revenue this month", value: formatInr(o.revenueThisMonth), note: "Indian time", icon: CalendarDaysIcon },
    { label: "Monthly recurring revenue", value: formatInr(o.mrr), note: "Yearly plans counted as ÷12", icon: RepeatIcon },
    {
      label: "Paying clients",
      value: String(o.paying),
      note: `${o.payingMonthly} monthly · ${o.payingYearly} yearly · ${plural(o.extraUsers, "extra user")}`,
      icon: BadgeCheckIcon,
    },
    { label: "On free trial", value: String(o.onTrial), note: `${o.signupsLast30Days} signups in 30 days`, icon: HourglassIcon },
    { label: "Trial ended, not paid", value: String(o.trialEnded), note: "Limited to 3 leads", icon: LockIcon },
    { label: "Trial → paid", value: `${conversion}%`, note: "Of clients whose trial finished", icon: TrendingUpIcon, bar: conversion },
    {
      label: "Free access",
      value: String(o.free),
      note: `Given by you · ${plural(o.pastDue, "payment issue")} · ${o.cancelled} cancelled`,
      icon: GiftIcon,
    },
  ];
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((t) => (
        <NotchCard key={t.label} icon={t.icon} highlight={t.highlight} className="min-h-[124px] gap-2.5 p-5">
          <span className={cn("pr-8 text-sm font-medium", t.highlight ? "text-highlight-foreground/90" : "text-foreground")}>
            {t.label}
          </span>
          <span className="mt-auto text-[26px] leading-none font-semibold tracking-tight tabular-nums">{t.value}</span>
          {t.bar !== undefined && (
            <div className="h-1.5 overflow-hidden rounded-full bg-chart-soft/60" aria-hidden>
              <div className="h-full rounded-full bg-lime" style={{ width: `${t.bar}%` }} />
            </div>
          )}
          <span className={cn("truncate text-xs", t.highlight ? "text-highlight-foreground/80" : "text-muted-foreground")}>
            {t.note}
          </span>
        </NotchCard>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Revenue chart

function monthLabel(month: string, withYear = false) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-IN", {
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/** Niceish axis top: 1, 2 or 5 × 10^n above the largest month. */
function niceMax(v: number) {
  if (v <= 0) return 100_000; // ₹1,000 so an empty chart still has a scale
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

function RevenueChart({ o, className }: { o: AdminOverview; className?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...o.revenueByMonth.map((m) => m.amount)));
  const ticks = [max, max / 2, 0];
  const best = o.revenueByMonth.reduce((b, m, i) => (m.amount > (o.revenueByMonth[b]?.amount ?? 0) ? i : b), 0);
  const yearTotal = o.revenueByMonth.reduce((n, m) => n + m.amount, 0);

  return (
    <Panel className={className}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitleRow title="Revenue by month" />
          <span className="text-xs text-muted-foreground">Payments received, last 12 months</span>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-[22px] leading-tight font-semibold tracking-tight tabular-nums">{formatInr(yearTotal)}</span>
          <span className="text-xs text-muted-foreground">in 12 months</span>
        </div>
      </div>
      <div>
        <div className="flex h-60 gap-3">
          <div className="flex flex-col justify-between pb-6 text-right text-[11px] text-muted-foreground tabular-nums">
            {ticks.map((t) => (
              <span key={t}>{formatInr(t)}</span>
            ))}
          </div>
          <div className="relative flex-1">
            {/* Recessive gridlines */}
            <div className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
              {ticks.map((t) => (
                <div key={t} className="border-t border-border/70" />
              ))}
            </div>
            <div className="absolute inset-x-0 top-0 bottom-0 flex items-end gap-1.5" aria-hidden>
              {o.revenueByMonth.map((m, i) => (
                <div
                  key={m.month}
                  className="relative flex h-full flex-1 flex-col items-center justify-end"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                >
                  <div className="flex w-full flex-1 items-end justify-center pb-0">
                    {/* Rounded bars like the home chart: the best month in solid blue, the rest soft
                        blue, and an empty month as a faint stub so the row never looks broken. */}
                    <div
                      className={cn(
                        "w-full max-w-10 rounded-lg transition-opacity",
                        m.amount === 0
                          ? "bg-muted"
                          : i === best
                            ? "bg-[linear-gradient(180deg,var(--chart-1),color-mix(in_oklch,var(--chart-1),white_25%))]"
                            : "bg-[linear-gradient(180deg,var(--chart-soft),color-mix(in_oklch,var(--chart-soft),white_45%))]",
                        hover !== null && hover !== i && "opacity-50",
                      )}
                      style={{ height: m.amount > 0 ? `${Math.max(4, (m.amount / max) * 100)}%` : 6 }}
                    />
                  </div>
                  <span className={cn("h-6 pt-1.5 text-[11px]", i === best && m.amount > 0 ? "font-medium text-primary" : "text-muted-foreground")}>
                    {monthLabel(m.month)}
                  </span>
                  {hover === i && (
                    <div className="absolute bottom-full z-10 mb-1 rounded-lg border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap shadow-pop">
                      <div className="text-muted-foreground">{monthLabel(m.month, true)}</div>
                      <div className="font-semibold tabular-nums">{formatInr(m.amount)}</div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        {/* The same numbers as a table, for screen readers. */}
        <table className="sr-only">
          <caption>Revenue by month</caption>
          <tbody>
            {o.revenueByMonth.map((m) => (
              <tr key={m.month}>
                <th scope="row">{monthLabel(m.month, true)}</th>
                <td>{formatInr(m.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** Client mix: one stacked bar across the top, then a row per group with its colour. */
function PlanMix({ o }: { o: AdminOverview }) {
  const rows = [
    { label: "Yearly plan", value: o.payingYearly, color: "bg-lime" },
    { label: "Monthly plan", value: o.payingMonthly, color: "bg-lime/60" },
    { label: "Free access", value: o.free, color: "bg-success" },
    { label: "Free trial", value: o.onTrial, color: "bg-chart-1" },
    { label: "Trial ended, not paid", value: o.trialEnded, color: "bg-chart-soft" },
    { label: "Payment issues", value: o.pastDue, color: "bg-warning" },
    { label: "Cancelled", value: o.cancelled, color: "bg-muted-foreground/40" },
  ];
  const total = rows.reduce((n, r) => n + r.value, 0);
  return (
    <Panel>
      <div className="flex flex-col gap-1.5">
        <CardTitleRow title="Clients" />
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full bg-primary-soft px-1.5 py-0.5 font-semibold text-primary tabular-nums">{o.clients}</span>
          <span className="text-muted-foreground">{o.clients === 1 ? "agency" : "agencies"} in total</span>
        </div>
      </div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {rows
          .filter((r) => r.value > 0)
          .map((r) => (
            <div key={r.label} className={cn("h-full", r.color)} style={{ flexGrow: r.value, flexBasis: 0 }} />
          ))}
      </div>
      <ul className="flex flex-col divide-y divide-border/60">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 py-2.5 text-sm">
            <span className={cn("size-2.5 shrink-0 rounded-full", r.color)} aria-hidden />
            <span className="flex-1">{r.label}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {total > 0 ? `${Math.round((r.value / total) * 100)}%` : "—"}
            </span>
            <span className="w-8 text-right font-semibold tabular-nums">{r.value}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------- Clients

function StatusBadge({ status }: { status: ClientStatus }) {
  const s = STATUS[status];
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", s.className)}>{s.label}</span>;
}

/** "Subscribed 42 days", "Trial: 3 days left", "Trial ended 12 Nov 2026". */
function tenure(c: AdminClient) {
  if (c.status === "free" && c.freeAccess) return c.freeAccess.until ? `Free until ${fmtDate(c.freeAccess.until)}` : "Free, no end date";
  if (c.subscribedDays !== null) return `Subscribed ${plural(c.subscribedDays, "day")}`;
  if (c.trialDaysLeft !== null) return c.trialDaysLeft === 0 ? "Trial ends today" : `Trial: ${plural(c.trialDaysLeft, "day")} left`;
  return `Trial ended ${fmtDate(c.trialEndsAt)}`;
}

function ClientsTable({ clients, onOpen }: { clients: AdminClient[]; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    const term = q.trim().toLowerCase();
    return clients.filter(
      (c) =>
        f.match(c) &&
        (!term || c.name.toLowerCase().includes(term) || c.owner?.email.toLowerCase().includes(term) || c.owner?.name.toLowerCase().includes(term)),
    );
  }, [clients, filter, q]);

  return (
    <Panel>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="shrink-0">
          <CardTitleRow title="All clients" />
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <div
            className="flex w-max max-w-full gap-1 overflow-x-auto rounded-full border border-border/70 bg-card p-1 shadow-card [scrollbar-width:none]"
            role="tablist"
            aria-label="Filter clients"
          >
            {FILTERS.map((f) => {
              const n = clients.filter(f.match).length;
              return (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    filter === f.key
                      ? "bg-primary text-primary-foreground shadow-card"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  {f.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-[11px] tabular-nums",
                      filter === f.key ? "bg-white/25" : "bg-muted",
                    )}
                  >
                    {n}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search agency or email…"
              aria-label="Search clients"
              className="h-9 w-60 rounded-full pl-8"
            />
          </div>
        </div>
      </div>
      <div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Agency</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Time with us</TableHead>
              <TableHead className="text-right">Users</TableHead>
              <TableHead className="text-right">Per period</TableHead>
              <TableHead className="text-right">Total paid</TableHead>
              <TableHead>Signed up</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  No clients match.
                </TableCell>
              </TableRow>
            ) : (
              shown.map((c) => (
                <TableRow
                  key={c.workspaceId}
                  className="cursor-pointer"
                  tabIndex={0}
                  onClick={() => onOpen(c.workspaceId)}
                  onKeyDown={(e) => e.key === "Enter" && onOpen(c.workspaceId)}
                >
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                        {initialsOf(c.name)}
                      </span>
                      <div className="flex min-w-0 flex-col">
                        <span className="font-medium">{c.name}</span>
                        <span className="text-xs text-muted-foreground">{c.owner?.email ?? "No owner"}</span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={c.status} />
                  </TableCell>
                  <TableCell>{c.status === "free" ? "Free" : c.period === "MONTHLY" ? "Monthly" : c.period === "YEARLY" ? "Yearly" : "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{tenure(c)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {c.users}
                    {c.extraUsers > 0 && <span className="text-muted-foreground"> (+{c.extraUsers})</span>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{c.amount !== null ? formatInr(c.amount) : "—"}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatInr(c.totalPaid)}</TableCell>
                  <TableCell className="text-muted-foreground">{fmtDate(c.createdAt)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </Panel>
  );
}

function ClientSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const client = useAdminClient(id);
  const setTrial = useSetTrial();
  const c = client.data;

  const giveDays = (days: number, done: string) =>
    id &&
    setTrial.mutate(
      { id, days },
      { onSuccess: () => toast.success(done), onError: (e) => toast.error(e.message) },
    );

  const facts: [string, React.ReactNode][] = c
    ? [
        ["Owner", c.owner ? `${c.owner.name} · ${c.owner.email}` : "—"],
        ["Status", <StatusBadge key="s" status={c.status} />],
        [
          "Plan",
          c.period
            ? `${c.period === "MONTHLY" ? "Monthly" : "Yearly"} · ${c.amount !== null ? formatInr(c.amount) : "—"}`
            : c.status === "free"
              ? "Free (no payment)"
              : "No plan yet",
        ],
        ["Time with us", tenure(c)],
        ["Subscribed since", fmtDate(c.startedAt)],
        ["Renews / ends", fmtDate(c.currentPeriodEnd)],
        ["Trial ends", fmtDate(c.trialEndsAt)],
        ...(c.freeAccess
          ? ([
              ["Free access", c.freeAccess.until ? `Until ${fmtDate(c.freeAccess.until)}` : "No end date"],
              ...(c.freeAccess.note ? ([["Note", c.freeAccess.note]] as [string, React.ReactNode][]) : []),
            ] as [string, React.ReactNode][])
          : []),
        ["Users", `${c.users} (${c.extraUsers} extra)`],
        ["Leads", String(c.leads)],
        ["Total paid", formatInr(c.totalPaid)],
        ["Signed up", fmtDate(c.createdAt)],
      ]
    : [];

  return (
    // A centred pop-up, the same as a lead's.
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop sm:max-w-xl">
        <div className="flex items-center gap-3 border-b border-border/70 py-4 pr-12 pl-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
            {c ? initialsOf(c.name) : "…"}
          </span>
          <div className="flex min-w-0 flex-col">
            <DialogTitle className="truncate text-base font-semibold">{c?.name ?? "Client"}</DialogTitle>
            <DialogDescription className="text-xs">Plan, payments and trial for this agency.</DialogDescription>
          </div>
        </div>
        {!c ? (
          <Skeleton className="m-5 h-64 rounded-xl" />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-5">
            <dl className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70 text-sm">
              {facts.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>

            <ClientFreeAccess key={c.workspaceId} client={c} />

            {c.status !== "paying" && c.status !== "free" && (
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">Trial</h3>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => giveDays(7, "Trial extended by 7 days")} disabled={setTrial.isPending}>
                    Give 7 more days
                  </Button>
                  {c.status === "trial" && (
                    <Button size="sm" variant="outline" onClick={() => giveDays(0, "Trial ended")} disabled={setTrial.isPending}>
                      End trial now
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Payments</h3>
              {c.payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">No payments yet.</p>
              ) : (
                <div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Plan</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {c.payments.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell>{fmtDate(p.paidAt)}</TableCell>
                          <TableCell>
                            {p.period === "MONTHLY" ? "Monthly" : "Yearly"}
                            {p.extraUsers > 0 && ` + ${plural(p.extraUsers, "user")}`}
                          </TableCell>
                          <TableCell className="text-right font-medium tabular-nums">{formatInr(p.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Free access

const LENGTHS = [
  { value: "1", label: "1 month" },
  { value: "3", label: "3 months" },
  { value: "6", label: "6 months" },
  { value: "12", label: "1 year" },
  { value: "forever", label: "No end" },
] as const;
type Length = (typeof LENGTHS)[number]["value"];
const monthsOf = (l: Length) => (l === "forever" ? null : Number(l));
const lengthLabel = (months: number | null) =>
  months === null ? "no end date" : months === 12 ? "1 year" : plural(months, "month");

/** How long + an optional note, shared by the email dialog and the client pop-up. */
function LengthAndNote({
  length,
  setLength,
  note,
  setNote,
}: {
  length: Length;
  setLength: (l: Length) => void;
  note: string;
  setNote: (n: string) => void;
}) {
  const noteId = useId();
  return (
    <>
      <Field>
        <FieldLabel>How long</FieldLabel>
        <Segmented value={length} onChange={setLength} options={LENGTHS} label="How long" className="w-full [&>button]:flex-1 [&>button]:px-1 [&>button]:text-xs" />
      </Field>
      <Field>
        <FieldLabel htmlFor={noteId}>Note (only admins see it)</FieldLabel>
        <Input id={noteId} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Partner agency, friend, beta tester" />
      </Field>
    </>
  );
}

/** Everyone using Wtflo free, plus emails waiting to sign up, and the "Give free access" button. */
function FreeAccessPanel({ clients, onOpen }: { clients: AdminClient[]; onOpen: (id: string) => void }) {
  const invites = useFreeAccessInvites();
  const removeInvite = useDeleteFreeAccessInvite();
  const removeFree = useRemoveFreeAccess();
  const [giving, setGiving] = useState(false);
  const free = clients.filter((c) => c.status === "free");
  const waiting = invites.data ?? [];

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitleRow title="Free access" />
          <p className="text-xs text-muted-foreground">
            People who use Wtflo without paying. Give it by email: it applies now if they have an account, or as soon as they sign up.
          </p>
        </div>
        <Button size="sm" onClick={() => setGiving(true)}>
          <GiftIcon />
          Give free access
        </Button>
      </div>

      {free.length === 0 && waiting.length === 0 ? (
        <p className="rounded-xl bg-canvas/70 px-4 py-6 text-center text-sm text-muted-foreground">Nobody has free access yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/60 rounded-xl border border-border/70">
          {free.map((c) => (
            <li key={c.workspaceId} className="flex items-center gap-3 px-4 py-3 text-sm">
              <button type="button" onClick={() => onOpen(c.workspaceId)} className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none focus-visible:underline">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-lime/30 text-xs font-semibold text-lime-foreground">
                  {initialsOf(c.name)}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{c.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {c.owner?.email ?? "No owner"}
                    {c.freeAccess?.note ? ` · ${c.freeAccess.note}` : ""}
                  </span>
                </span>
              </button>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {c.freeAccess?.until ? `Until ${fmtDate(c.freeAccess.until)}` : "No end date"}
              </span>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Remove free access for ${c.name}`}
                title="Remove free access"
                disabled={removeFree.isPending}
                onClick={() =>
                  removeFree.mutate(c.workspaceId, {
                    onSuccess: () => toast.success(`Free access removed for ${c.name}`),
                    onError: (e) => toast.error(e.message),
                  })
                }
              >
                <XIcon />
              </Button>
            </li>
          ))}
          {waiting.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                {initialsOf(i.email)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{i.email}</span>
                <span className="truncate text-xs text-muted-foreground">
                  Waiting for them to sign up · {lengthLabel(i.months)}
                  {i.note ? ` · ${i.note}` : ""}
                </span>
              </span>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Cancel free access for ${i.email}`}
                title="Cancel"
                disabled={removeInvite.isPending}
                onClick={() =>
                  removeInvite.mutate(i.id, {
                    onSuccess: () => toast.success(`Cancelled free access for ${i.email}`),
                    onError: (e) => toast.error(e.message),
                  })
                }
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={giving} onOpenChange={setGiving}>
        <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop sm:max-w-md">
          {giving && <GiveFreeAccessForm onDone={() => setGiving(false)} />}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function GiveFreeAccessForm({ onDone }: { onDone: () => void }) {
  const grant = useGrantFreeAccess();
  const emailId = useId();
  const [email, setEmail] = useState("");
  const [length, setLength] = useState<Length>("forever");
  const [note, setNote] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    grant.mutate(
      { email: email.trim(), months: monthsOf(length), note: note.trim() || undefined },
      {
        onSuccess: (r) => {
          toast.success(
            r.applied.length
              ? `Free access is on for ${r.applied.map((w) => w.name).join(", ")}`
              : `Saved. ${email.trim()} gets free access as soon as they sign up.`,
          );
          onDone();
        },
        onError: (err) => toast.error(err.message),
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-start gap-3 border-b border-border/70 py-4 pr-12 pl-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/30 text-lime-foreground">
          <GiftIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <DialogTitle className="text-base font-semibold">Give free access</DialogTitle>
          <DialogDescription className="text-xs">
            Everything unlocked, no payment. If they already have an account it starts now; otherwise it starts when they sign up with this email.
          </DialogDescription>
        </div>
      </div>
      <div className="flex flex-col gap-4 overflow-y-auto p-5">
        <Field>
          <FieldLabel htmlFor={emailId}>Their email</FieldLabel>
          <Input id={emailId} type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@agency.com" />
        </Field>
        <LengthAndNote length={length} setLength={setLength} note={note} setNote={setNote} />
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border/70 bg-canvas/60 px-5 py-3.5">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={grant.isPending || !email.trim()}>
          {grant.isPending ? "Saving…" : "Give free access"}
        </Button>
      </div>
    </form>
  );
}

/** Inside a client's pop-up: give, change or remove their free access. */
function ClientFreeAccess({ client }: { client: AdminClient }) {
  const setFree = useSetFreeAccess();
  const removeFree = useRemoveFreeAccess();
  const fa = client.freeAccess;
  const [editing, setEditing] = useState(false);
  const [length, setLength] = useState<Length>("forever");
  const [note, setNote] = useState(fa?.note ?? "");
  const busy = setFree.isPending || removeFree.isPending;

  const save = () =>
    setFree.mutate(
      { id: client.workspaceId, months: monthsOf(length), note: note.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(`Free access ${fa ? "updated" : "given"}: ${lengthLabel(monthsOf(length))}`);
          setEditing(false);
        },
        onError: (e) => toast.error(e.message),
      },
    );

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-canvas/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <GiftIcon className="size-4 text-success" />
            Free access
          </h3>
          <p className="text-xs text-muted-foreground">
            {fa
              ? `On ${fa.until ? `until ${fmtDate(fa.until)}` : "with no end date"}. They don't need to pay.`
              : "Let this agency use everything without paying."}
          </p>
        </div>
        {!editing && (
          <div className="flex shrink-0 gap-2">
            {fa && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  removeFree.mutate(client.workspaceId, {
                    onSuccess: () => toast.success("Free access removed"),
                    onError: (e) => toast.error(e.message),
                  })
                }
              >
                Remove
              </Button>
            )}
            <Button size="sm" variant={fa ? "outline" : "default"} disabled={busy} onClick={() => setEditing(true)}>
              {fa ? "Change" : "Give free access"}
            </Button>
          </div>
        )}
      </div>
      {editing && (
        <>
          <LengthAndNote length={length} setLength={setLength} note={note} setNote={setNote} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </Button>
            <Button size="sm" onClick={save} disabled={busy}>
              {setFree.isPending ? "Saving…" : fa ? "Save" : "Give free access"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
