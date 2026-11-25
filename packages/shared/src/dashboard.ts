import { z } from 'zod';
import type { LeadSource, StageKind } from './leads-constants.js';

export const DASHBOARD_PERIODS = [7, 30, 90] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

export const dashboardQuerySchema = z.object({
  days: z.coerce
    .number()
    .refine((d): d is DashboardPeriod => (DASHBOARD_PERIODS as readonly number[]).includes(d), 'Use 7, 30 or 90')
    .default(30),
});
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

/** This period and the one before it, for "vs last period". */
export interface Compared {
  current: number;
  previous: number;
}

/** GET /dashboard/summary?days=30: numbers for the Home dashboard. Respects the member's lead visibility. */
export interface DashboardSummary {
  /** Workspace timezone; days are calendar days in it. */
  timezone: string;
  currency: string;
  days: DashboardPeriod;
  /** Value of leads won in the period. */
  wonValue: Compared;
  newLeads: Compared;
  /** Meetings booked (created) in the period. */
  meetings: Compared;
  /** Average new leads per day. */
  leadsPerDay: Compared;
  /** One entry per day, oldest first. */
  leadsByDay: { date: string; count: number }[];
  /** All visible leads by where they are now. */
  status: { open: number; won: number; lost: number };
  /** The default pipeline, stage by stage (all visible leads). */
  pipeline: {
    name: string;
    openValue: number;
    stages: { id: string; name: string; color: string; kind: StageKind; count: number; value: number }[];
  } | null;
  /** Top members in the period: leads they own that came in, and what they won. */
  team: { userId: string; name: string; leads: number; won: number; wonValue: number }[];
  /** New leads in the period by source, largest first. */
  sources: { source: LeadSource; count: number }[];
}
