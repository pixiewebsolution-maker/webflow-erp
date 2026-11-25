"use client";

import {
  EXTRA_USER_PRICE,
  PLAN_PRICE,
  formatInr,
  planAmount,
  type BillingPeriod,
  type BillingSummary,
} from "@wtflo/shared";
import { CheckIcon, CircleAlertIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { formatDate } from "@/components/crm/bits";
import { ConnectUnavailable } from "@/components/integrations/connect-unavailable";
import { useIsAdmin, useWorkspaceContext } from "@/components/workspace-context";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBilling, useCancelPlan, useSubscribe } from "@/lib/billing-queries";
import { cn } from "@/lib/utils";

const fmtDate = (iso: string | null) => (iso ? formatDate(iso) : "—");
const YEARLY_SAVING = PLAN_PRICE.MONTHLY * 12 - PLAN_PRICE.YEARLY;

const FEATURES = [
  "Unlimited leads from Facebook, Instagram, booking pages and imports",
  "Kanban board, lead scoring and automatic assignment",
  "Calendar, booking pages and Google Calendar sync",
  "Tasks, notes and the full lead timeline",
];

export default function BillingPage() {
  const billing = useBilling();
  if (billing.isError) return <p className="text-sm text-muted-foreground">{billing.error.message}</p>;
  if (!billing.data) return <Skeleton className="h-64" />;
  return (
    <>
      <CurrentPlan data={billing.data} />
      {billing.data.access !== "free" && (!billing.data.subscription || billing.data.access !== "active") && (
        <ChoosePlan data={billing.data} />
      )}
      <PaymentHistory data={billing.data} />
    </>
  );
}

function CurrentPlan({ data }: { data: BillingSummary }) {
  const { workspace } = useWorkspaceContext();
  const sub = data.subscription;
  const active = data.access === "active" && sub;

  let title: string;
  let detail: string;
  let badge: { label: string; tone: "default" | "warning" | "muted" };
  if (active) {
    const per = sub.period === "MONTHLY" ? "month" : "year";
    title = `${sub.period === "MONTHLY" ? "Monthly" : "Yearly"} plan`;
    const users = sub.extraUsers > 0 ? ` (includes ${sub.extraUsers} extra user${sub.extraUsers === 1 ? "" : "s"})` : "";
    detail = sub.cancelledAt
      ? `${formatInr(sub.amount)} per ${per}${users}. Cancelled: you have full access until ${fmtDate(sub.currentPeriodEnd)}.`
      : `${formatInr(sub.amount)} per ${per}${users}. Renews on ${fmtDate(sub.currentPeriodEnd)}.`;
    badge =
      sub.status === "PAST_DUE"
        ? { label: "Payment failed", tone: "warning" }
        : sub.cancelledAt
          ? { label: "Cancelled", tone: "muted" }
          : { label: "Active", tone: "default" };
  } else if (data.access === "free") {
    title = "Free access";
    const until = data.freeAccess?.until;
    detail = until
      ? `Wtflo has given you free access until ${fmtDate(until)}. Everything is unlocked and no payment is needed.`
      : "Wtflo has given you free access with no end date. Everything is unlocked and no payment is needed.";
    badge = { label: "Free", tone: "default" };
  } else if (data.access === "trial") {
    const d = data.trialDaysLeft ?? 0;
    title = "Free trial";
    detail = `${d === 0 ? "Ends today" : `${d} day${d === 1 ? "" : "s"} left`} (until ${fmtDate(data.trialEndsAt)}). Everything is unlocked. Choose a plan any time; no card was needed to start.`;
    badge = { label: "Trial", tone: "default" };
  } else {
    title = "Trial ended";
    detail = `You can still see your first few leads${data.hiddenLeadCount > 0 ? `, and ${data.hiddenLeadCount} more are waiting` : ""}. Subscribe to unlock everything again. Nothing has been deleted.`;
    badge = { label: "Locked", tone: "warning" };
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {title}
          <Badge
            variant={badge.tone === "default" ? "secondary" : "outline"}
            className={cn(badge.tone === "warning" && "border-warning/30 bg-warning-soft text-warning")}
          >
            {badge.label}
          </Badge>
        </CardTitle>
        <CardDescription>{detail}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">
          {data.users} user{data.users === 1 ? "" : "s"} in {workspace?.name ?? "this workspace"}
          {data.extraUsers > 0 && ` · ${data.extraUsers} billed as extra (${formatInr(EXTRA_USER_PRICE.MONTHLY)}/month each)`}
        </span>
        {active && !sub.cancelledAt && workspace?.role === "OWNER" && <CancelButton endsOn={sub.currentPeriodEnd} />}
      </CardContent>
    </Card>
  );
}

function ChoosePlan({ data }: { data: BillingSummary }) {
  const isAdmin = useIsAdmin();
  const [period, setPeriod] = useState<BillingPeriod>("YEARLY");
  const subscribe = useSubscribe();
  const extra = data.extraUsers;

  const plans: { period: BillingPeriod; name: string; price: string; per: string; note: string }[] = [
    { period: "MONTHLY", name: "Monthly", price: formatInr(PLAN_PRICE.MONTHLY), per: "/month", note: "Cancel any time" },
    {
      period: "YEARLY",
      name: "Yearly",
      price: formatInr(PLAN_PRICE.YEARLY),
      per: "/year",
      note: `Save ${formatInr(YEARLY_SAVING)} a year`,
    },
  ];
  const total = planAmount(period, extra);

  function pay() {
    subscribe.mutate(period, {
      onSuccess: () => toast.success("You're subscribed. Everything is unlocked."),
      onError: (e) => {
        if (e.message !== "cancelled") toast.error(e.message);
      },
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Choose your plan</CardTitle>
        <CardDescription>Prices in Indian rupees. The owner is included; each extra user is ₹199 a month.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div role="radiogroup" aria-label="Billing period" className="grid gap-3 sm:grid-cols-2">
          {plans.map((p) => {
            const selected = p.period === period;
            return (
              <button
                key={p.period}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setPeriod(p.period)}
                className={cn(
                  "flex flex-col gap-1 rounded-xl border p-4 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  selected ? "border-primary bg-primary-soft/50 ring-1 ring-primary" : "hover:bg-muted/50",
                )}
              >
                <span className="flex items-center justify-between text-sm font-medium">
                  {p.name}
                  {p.period === "YEARLY" && <Badge variant="secondary">Best value</Badge>}
                </span>
                <span className="text-2xl font-semibold tabular-nums">
                  {p.price}
                  <span className="text-sm font-normal text-muted-foreground">{p.per}</span>
                </span>
                <span className="text-[13px] text-muted-foreground">{p.note}</span>
              </button>
            );
          })}
        </div>

        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {FEATURES.map((f) => (
            <li key={f} className="flex gap-2">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" />
              <span>{f}</span>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-1 rounded-xl bg-muted/60 p-4 text-sm">
          <div className="flex justify-between">
            <span>{period === "MONTHLY" ? "Monthly" : "Yearly"} plan</span>
            <span className="tabular-nums">{formatInr(PLAN_PRICE[period])}</span>
          </div>
          {extra > 0 && (
            <div className="flex justify-between">
              <span>
                {extra} extra user{extra === 1 ? "" : "s"} × {formatInr(EXTRA_USER_PRICE[period])}
              </span>
              <span className="tabular-nums">{formatInr(EXTRA_USER_PRICE[period] * extra)}</span>
            </div>
          )}
          <div className="mt-1 flex justify-between border-t pt-2 font-semibold">
            <span>Total per {period === "MONTHLY" ? "month" : "year"}</span>
            <span className="tabular-nums">{formatInr(total)}</span>
          </div>
        </div>

        {!data.available ? (
          <ConnectUnavailable
            label="Subscribe"
            developerNotes={
              <p>
                Add <code className="font-mono text-xs text-foreground">RAZORPAY_KEY_ID</code>,{" "}
                <code className="font-mono text-xs text-foreground">RAZORPAY_KEY_SECRET</code> and{" "}
                <code className="font-mono text-xs text-foreground">RAZORPAY_WEBHOOK_SECRET</code> to the API settings.
                Full steps: <code className="font-mono text-xs">docs/05-server-setup.md</code>.
              </p>
            }
          />
        ) : isAdmin ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={pay} disabled={subscribe.isPending}>
              {subscribe.isPending ? "Opening Razorpay…" : `Subscribe for ${formatInr(total)}`}
            </Button>
            <span className="text-[13px] text-muted-foreground">
              Pay securely with UPI, card or net banking through Razorpay. Renews automatically.
            </span>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm">
            <CircleAlertIcon className="size-4 text-muted-foreground" />
            Ask the workspace owner or an admin to choose a plan.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function CancelButton({ endsOn }: { endsOn: string | null }) {
  const cancel = useCancelPlan();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm">
          Cancel plan
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel your plan?</AlertDialogTitle>
          <AlertDialogDescription>
            It won&apos;t renew. You keep full access until {fmtDate(endsOn)}; after that only your first few leads
            stay visible until you subscribe again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep my plan</AlertDialogCancel>
          <AlertDialogAction
            onClick={() =>
              cancel.mutate(undefined, {
                onSuccess: () => toast.success("Your plan won't renew"),
                onError: (e) => toast.error(e.message),
              })
            }
          >
            Cancel plan
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PaymentHistory({ data }: { data: BillingSummary }) {
  if (data.payments.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Payments</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-6">Date</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Method</TableHead>
              <TableHead className="pr-6 text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.payments.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="pl-6">{fmtDate(p.paidAt)}</TableCell>
                <TableCell>
                  {p.period === "MONTHLY" ? "Monthly" : "Yearly"}
                  {p.extraUsers > 0 && ` + ${p.extraUsers} user${p.extraUsers === 1 ? "" : "s"}`}
                </TableCell>
                <TableCell className="capitalize">{p.method ?? "—"}</TableCell>
                <TableCell className="pr-6 text-right tabular-nums">{formatInr(p.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
