"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AvailabilityResponse,
  BookingResponse,
  CalendarResponse,
  CreateBookingInput,
  CreateEventTypeInput,
  EventTypeResponse,
  GoogleCalendarListItem,
  GoogleConnectionResponse,
  GoogleSettingsInput,
  PublicBookInput,
  PublicBookResult,
  PublicBookingResponse,
  PublicEventTypeResponse,
  SlotsResponse,
  UpdateAvailabilityInput,
  UpdateBookingInput,
  UpdateEventTypeInput,
} from "@wtflo/shared";
import { useWorkspaceId } from "@/components/workspace-context";
import { api } from "./api";
import { toQueryString } from "./crm-queries";

/** Query keys: resource name first, workspace id second (public ones have no workspace). */
export const schedulingKeys = {
  availability: (ws: string | null, userId: string | null) => ["availability", ws, userId] as const,
  eventTypes: (ws: string | null) => ["event-types", ws] as const,
  calendar: (ws: string | null, from: string, to: string, userIds?: string) => ["calendar", ws, from, to, userIds ?? ""] as const,
  leadBookings: (ws: string | null, leadId: string | null) => ["lead-bookings", ws, leadId] as const,
  google: () => ["google-connection"] as const,
  googleCalendars: () => ["google-calendars"] as const,
  publicEvent: (ws: string, event: string) => ["public-event", ws, event] as const,
  publicSlots: (ws: string, event: string, from: string, to: string, tz: string, reschedule?: string) =>
    ["public-slots", ws, event, from, to, tz, reschedule ?? ""] as const,
  publicBooking: (token: string) => ["public-booking", token] as const,
};

function useInvalidateBookings() {
  const qc = useQueryClient();
  return (leadId?: string | null) => {
    void qc.invalidateQueries({ queryKey: ["calendar"] });
    void qc.invalidateQueries({ queryKey: ["lead-bookings"] });
    if (leadId) {
      void qc.invalidateQueries({
        predicate: (q) => (q.queryKey[0] === "activities" || q.queryKey[0] === "lead") && q.queryKey[2] === leadId,
      });
    }
    // Bookings can move a lead to another stage.
    void qc.invalidateQueries({ queryKey: ["board"] });
  };
}

// ---------------------------------------------------------------- Availability

/** Working hours of a member (default: me). */
export function useAvailability(userId?: string | null) {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: schedulingKeys.availability(ws, userId ?? null),
    queryFn: () => api<AvailabilityResponse>(`/availability${toQueryString({ userId })}`),
    enabled: !!ws,
  });
}

export function useUpdateAvailability(userId?: string | null) {
  const ws = useWorkspaceId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateAvailabilityInput) =>
      api<AvailabilityResponse>(`/availability${toQueryString({ userId })}`, { method: "PUT", body: input }),
    onSuccess: (data) => qc.setQueryData(schedulingKeys.availability(ws, userId ?? null), data),
  });
}

// ---------------------------------------------------------------- Event types (booking pages)

export function useEventTypes() {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: schedulingKeys.eventTypes(ws),
    queryFn: () => api<EventTypeResponse[]>("/event-types"),
    enabled: !!ws,
  });
}

export function useEventTypeMutations() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["event-types"] });
  return {
    create: useMutation({
      mutationFn: (input: CreateEventTypeInput) => api<EventTypeResponse>("/event-types", { method: "POST", body: input }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...input }: UpdateEventTypeInput & { id: string }) =>
        api<EventTypeResponse>(`/event-types/${id}`, { method: "PATCH", body: input }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api(`/event-types/${id}`, { method: "DELETE" }),
      onSuccess: refresh,
    }),
  };
}

// ---------------------------------------------------------------- Calendar & bookings

/** Bookings (and Google busy blocks) between two ISO instants. */
export function useCalendar(from: string, to: string, userIds?: string[]) {
  const ws = useWorkspaceId();
  const ids = userIds?.length ? userIds.join(",") : undefined;
  return useQuery({
    queryKey: schedulingKeys.calendar(ws, from, to, ids),
    queryFn: () => api<CalendarResponse>(`/calendar${toQueryString({ from, to, userIds: ids })}`),
    enabled: !!ws,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

export function useLeadBookings(leadId: string | null) {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: schedulingKeys.leadBookings(ws, leadId),
    queryFn: () => api<BookingResponse[]>(`/bookings${toQueryString({ leadId })}`),
    enabled: !!ws && !!leadId,
  });
}

export function useBookingMutations() {
  const invalidate = useInvalidateBookings();
  return {
    create: useMutation({
      mutationFn: (input: CreateBookingInput) => api<BookingResponse>("/bookings", { method: "POST", body: input }),
      onSuccess: (b) => invalidate(b.lead.id),
    }),
    update: useMutation({
      mutationFn: ({ id, ...input }: UpdateBookingInput & { id: string }) =>
        api<BookingResponse>(`/bookings/${id}`, { method: "PATCH", body: input }),
      onSuccess: (b) => invalidate(b.lead.id),
    }),
    cancel: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason?: string | null }) =>
        api<BookingResponse>(`/bookings/${id}/cancel`, { method: "POST", body: { reason: reason ?? null } }),
      onSuccess: (b) => invalidate(b.lead.id),
    }),
  };
}

// ---------------------------------------------------------------- Google Calendar (per user)

export function useGoogleConnection() {
  return useQuery({
    queryKey: schedulingKeys.google(),
    queryFn: () => api<GoogleConnectionResponse>("/integrations/google", { workspace: false }),
  });
}

export function useGoogleCalendars(enabled: boolean) {
  return useQuery({
    queryKey: schedulingKeys.googleCalendars(),
    queryFn: () => api<GoogleCalendarListItem[]>("/integrations/google/calendars", { workspace: false }),
    enabled,
  });
}

export function useGoogleMutations() {
  const qc = useQueryClient();
  return {
    /** Sends the browser to Google's consent screen. */
    connect: useMutation({
      mutationFn: async () => {
        const { url } = await api<{ url: string }>("/integrations/google/connect", { workspace: false });
        window.location.href = url;
      },
    }),
    update: useMutation({
      mutationFn: (input: GoogleSettingsInput) =>
        api<GoogleConnectionResponse>("/integrations/google", { method: "PATCH", body: input, workspace: false }),
      onSuccess: (data) => qc.setQueryData(schedulingKeys.google(), data),
    }),
    disconnect: useMutation({
      mutationFn: () => api("/integrations/google", { method: "DELETE", workspace: false }),
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: schedulingKeys.google() });
        qc.removeQueries({ queryKey: schedulingKeys.googleCalendars() });
      },
    }),
  };
}

// ---------------------------------------------------------------- Public booking page (no login)

export function usePublicEvent(workspace: string, event: string) {
  return useQuery({
    queryKey: schedulingKeys.publicEvent(workspace, event),
    queryFn: () => api<PublicEventTypeResponse>(`/public/book/${workspace}/${event}`, { workspace: false }),
    retry: false,
  });
}

/** Slots for a date range (YYYY-MM-DD) in the visitor's timezone. Pass `reschedule` (manage token) when moving a booking. */
export function usePublicSlots(
  workspace: string,
  event: string,
  range: { from: string; to: string; timezone: string } | null,
  reschedule?: string,
) {
  return useQuery({
    queryKey: schedulingKeys.publicSlots(workspace, event, range?.from ?? "", range?.to ?? "", range?.timezone ?? "", reschedule),
    queryFn: () =>
      api<SlotsResponse>(
        `/public/book/${workspace}/${event}/slots${toQueryString({ ...range, reschedule })}`,
        { workspace: false },
      ),
    enabled: !!range,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function usePublicBook(workspace: string, event: string) {
  return useMutation({
    mutationFn: (input: PublicBookInput) =>
      api<PublicBookResult>(`/public/book/${workspace}/${event}`, { method: "POST", body: input, workspace: false }),
  });
}

export function usePublicBooking(token: string) {
  return useQuery({
    queryKey: schedulingKeys.publicBooking(token),
    queryFn: () => api<PublicBookingResponse>(`/public/bookings/${token}`, { workspace: false }),
    retry: false,
  });
}

export function usePublicBookingMutations(token: string) {
  const qc = useQueryClient();
  const set = (data: PublicBookingResponse) => qc.setQueryData(schedulingKeys.publicBooking(token), data);
  return {
    reschedule: useMutation({
      mutationFn: (input: { startAt: string; timezone?: string }) =>
        api<PublicBookingResponse>(`/public/bookings/${token}/reschedule`, { method: "POST", body: input, workspace: false }),
      onSuccess: set,
    }),
    cancel: useMutation({
      mutationFn: (reason: string | null) =>
        api<PublicBookingResponse>(`/public/bookings/${token}/cancel`, { method: "POST", body: { reason }, workspace: false }),
      onSuccess: set,
    }),
  };
}

/** The visitor's timezone from the browser (falls back to the given default). */
export function browserTimezone(fallback = "UTC"): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || fallback;
  } catch {
    return fallback;
  }
}
