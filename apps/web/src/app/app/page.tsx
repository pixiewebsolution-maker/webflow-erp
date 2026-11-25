"use client";

import { useQuery } from "@tanstack/react-query";
import { DASHBOARD_PERIODS, type DashboardPeriod, type DashboardSummary } from "@wtflo/shared";
import {
  CalendarDaysIcon,
  DownloadIcon,
  Link2Icon,
  ListTreeIcon,
  MegaphoneIcon,
  MessageCircleIcon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { LockedLeadsNotice } from "@/components/billing/plan-gate";
import { useMoney } from "@/components/crm/bits";
import { SetupStrip, type SetupStep } from "@/components/dashboard/setup-strip";
import { KpiCard, PipelineChart, SourcesCard, StatusGauge, TeamTable } from "@/components/dashboard/widgets";
import { PageHeader } from "@/components/page-header";
import { useWorkspaceContext, useWorkspaceId } from "@/components/workspace-context";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { downloadLeadsCsv, usePipelines } from "@/lib/crm-queries";
import { useMetaConnection } from "@/lib/meta-queries";
import { useEventTypes, useGoogleConnection } from "@/lib/scheduling-queries";
import { useMe, useMembers } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";

function useDashboard(days: DashboardPeriod) {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: ["dashboard", ws, days],
    queryFn: () => api<DashboardSummary>(`/dashboard/summary?days=${days}`),
    enabled: !!ws,
    refetchInterval: 60_000,
  });
}

export default function HomePage() {
  // Data can already be cached when the page hydrates; render it only afterwards so the
  // first client render matches the server HTML.
  const ready = useHydrated();
  const me = useMe();
  const ws = useWorkspaceId();
  const { workspace: currentWorkspace } = useWorkspaceContext();
  const workspace = ready ? currentWorkspace : null;
  const firstName = (ready && me.data?.name.split(" ")[0]) || "";
  const [days, setDays] = useState<DashboardPeriod>(30);
  const dashboard = useDashboard(days);
  const steps = useSetupSteps(ready);
  const [exporting, setExporting] = useState(false);

  async function exportCsv() {
    if (!ws) return;
    setExporting(true);
    try {
      await downloadLeadsCsv({}, ws);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          firstName && workspace ? `Welcome back, ${firstName}. Here's how ${workspace.name} is doing.` : "Here's how your leads are doing."
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={exportCsv} disabled={exporting}>
              {exporting ? "Exporting…" : "Export"}
              <DownloadIcon />
            </Button>
            <Select value={String(days)} onValueChange={(v) => setDays(Number(v) as DashboardPeriod)}>
              <SelectTrigger className="w-36 bg-background" aria-label="Period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {DASHBOARD_PERIODS.map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    Last {d} days
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />
      <LockedLeadsNotice />
      <SetupStrip steps={steps} />
      {dashboard.isError ? (
        <p className="text-sm text-muted-foreground">{dashboard.error.message}</p>
      ) : !dashboard.data ? (
        <DashboardSkeleton />
      ) : (
        <Dashboard data={dashboard.data} />
      )}
    </>
  );
}

function Dashboard({ data }: { data: DashboardSummary }) {
  const money = useMoney();
  const period = `last ${data.days} days`;
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          highlight
          title="Won revenue"
          value={money(data.wonValue.current) || money(0)}
          compare={data.wonValue}
          previousLabel={`vs previous ${data.days} days ${money(data.wonValue.previous) || money(0)}`}
          href="/app/board"
        />
        <KpiCard
          title="New leads"
          value={String(data.newLeads.current)}
          compare={data.newLeads}
          previousLabel={`vs previous ${data.days} days: ${data.newLeads.previous}`}
          href="/app/leads"
        />
        <KpiCard
          title="Meetings booked"
          value={String(data.meetings.current)}
          compare={data.meetings}
          previousLabel={`vs previous ${data.days} days: ${data.meetings.previous}`}
          href="/app/calendar"
        />
        <KpiCard
          title="Leads per day"
          value={data.leadsPerDay.current.toFixed(1)}
          compare={data.leadsPerDay}
          previousLabel={period}
          href="/app/leads"
          trend={data.leadsByDay.map((d) => d.count)}
        />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <PipelineChart data={data} />
        <StatusGauge data={data} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <TeamTable data={data} />
        <SourcesCard data={data} />
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-hidden>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[132px] rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-80 rounded-2xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  );
}

/** The 7 setup steps, from data the app already loads. */
function useSetupSteps(ready: boolean): SetupStep[] {
  const members = useMembers();
  const pipelines = usePipelines();
  const eventTypes = useEventTypes();
  const google = useGoogleConnection();
  const meta = useMetaConnection();
  return [
    {
      label: "Add leads",
      description: "Add leads by hand or import a CSV from your spreadsheet.",
      icon: UsersIcon,
      done: ready && (pipelines.data ?? []).some((p) => p.leadCount > 0),
      href: "/app/board",
    },
    {
      label: "Invite team",
      description: "Add the agents who will work your leads.",
      icon: UserPlusIcon,
      done: ready && (members.data?.length ?? 0) > 1,
      href: "/app/settings/team",
    },
    {
      label: "Connect Facebook",
      description: "New Facebook & Instagram leads land on your board in seconds.",
      icon: MegaphoneIcon,
      done: ready && !!meta.data?.connected && (meta.data.pages ?? []).some((p) => p.subscribed),
      href: "/app/settings/integrations",
    },
    {
      label: "Lead forms",
      description: "Your Facebook lead forms send their leads to the pipeline.",
      icon: ListTreeIcon,
      // Active forms send leads to the pipeline's first stage unless another stage is picked.
      done: ready && (meta.data?.pages ?? []).some((p) => p.subscribed && p.forms.some((f) => f.active)),
      href: "/app/settings/integrations",
    },
    {
      label: "Booking page",
      description: "Let prospects book a call. Each booking becomes a lead.",
      icon: Link2Icon,
      done: ready && (eventTypes.data?.length ?? 0) > 0,
      href: "/app/booking-pages",
    },
    {
      label: "Google Calendar",
      description: "Block your busy times and add bookings to your calendar with a Meet link.",
      icon: CalendarDaysIcon,
      done: ready && !!google.data?.connected && google.data.status === "OK",
      href: "/app/settings/integrations",
    },
    {
      label: "WhatsApp",
      description: "Message leads and send booking confirmations.",
      icon: MessageCircleIcon,
      done: false,
      comingSoon: true,
    },
  ];
}
