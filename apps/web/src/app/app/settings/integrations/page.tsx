"use client";

import type { GoogleCalendarListItem, GoogleConnectionResponse } from "@wtflo/shared";
import { CalendarDaysIcon, ChevronRightIcon, CircleAlertIcon, CircleCheckIcon, MessageCircleIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ConnectUnavailable } from "@/components/integrations/connect-unavailable";
import { MetaLeadAdsCard } from "@/components/integrations/meta-lead-ads-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useGoogleCalendars, useGoogleConnection, useGoogleMutations } from "@/lib/scheduling-queries";

export default function IntegrationsPage() {
  return (
    <>
      <Suspense>
        <GoogleResultToast />
        <MetaResultToast />
      </Suspense>
      <MetaLeadAdsCard />
      <GoogleCalendarCard />
      <ComingSoonCard
        icon={MessageCircleIcon}
        title="WhatsApp"
        description="Connect your WhatsApp number once to message leads and send booking confirmations and reminders."
        connectLabel="Connect WhatsApp"
      />
    </>
  );
}

/** After Google sends the user back (?google=connected|error), show the result once and clean the URL. */
function GoogleResultToast() {
  const params = useSearchParams();
  const router = useRouter();
  const shown = useRef(false);
  const result = params.get("google");
  const reason = params.get("reason");

  useEffect(() => {
    if (!result || shown.current) return;
    shown.current = true;
    if (result === "connected") toast.success("Google Calendar connected");
    else toast.error(reason ?? "Couldn't connect Google Calendar");
    router.replace("/app/settings/integrations");
  }, [result, reason, router]);

  return null;
}

/** After Facebook Login sends the user back (?meta=connected|error), show the result once and clean the URL. */
function MetaResultToast() {
  const params = useSearchParams();
  const router = useRouter();
  const shown = useRef(false);
  const result = params.get("meta");
  const reason = params.get("reason");

  useEffect(() => {
    if (!result || shown.current) return;
    shown.current = true;
    if (result === "connected") toast.success("Facebook connected. New leads will land on your board.");
    else toast.error(reason ?? "Couldn't connect Facebook");
    router.replace("/app/settings/integrations");
  }, [result, reason, router]);

  return null;
}

function GoogleCalendarCard() {
  const conn = useGoogleConnection();
  const { connect, disconnect } = useGoogleMutations();

  const connectButton = (label: string) => (
    <Button
      onClick={() => connect.mutate(undefined, { onError: (e) => toast.error(e.message) })}
      disabled={connect.isPending}
    >
      {connect.isPending ? "Opening Google…" : label}
    </Button>
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <CalendarDaysIcon className="size-5" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <CardTitle className="flex flex-wrap items-center gap-2">
              Google Calendar
              {conn.data?.connected && conn.data.status === "OK" && <Badge variant="secondary">Connected</Badge>}
              {conn.data?.status === "ERROR" && <Badge variant="destructive">Needs reconnecting</Badge>}
            </CardTitle>
            <CardDescription>
              Connect your Google account and you&apos;re done: your busy times block booking slots, and new bookings go
              into your calendar with a Google Meet link. Each teammate connects their own.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {conn.isPending ? (
          <Skeleton className="h-16" />
        ) : !conn.data?.available ? (
          <ConnectUnavailable
            label="Connect Google Calendar"
            note="Bookings already work without it: invites are sent by email."
            developerNotes={
              <p>
                Add <code className="font-mono text-xs text-foreground">GOOGLE_CLIENT_ID</code> and{" "}
                <code className="font-mono text-xs text-foreground">GOOGLE_CLIENT_SECRET</code> to the API settings to
                switch this on for every client. Full steps: <code className="font-mono text-xs">docs/05-server-setup.md</code>.
              </p>
            }
          />
        ) : !conn.data.connected ? (
          <div>{connectButton("Connect Google Calendar")}</div>
        ) : (
          <ConnectedSettings conn={conn.data} reconnect={connectButton("Reconnect")} />
        )}
      </CardContent>
      {conn.data?.connected && (
        <CardFooter className="justify-end">
          <Button
            variant="outline"
            onClick={() =>
              disconnect.mutate(undefined, {
                onSuccess: () => toast.success("Google Calendar disconnected"),
                onError: (e) => toast.error(e.message),
              })
            }
            disabled={disconnect.isPending}
          >
            Disconnect
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}

function ConnectedSettings({ conn, reconnect }: { conn: GoogleConnectionResponse; reconnect: React.ReactNode }) {
  const calendars = useGoogleCalendars(conn.status === "OK");
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-sm">
        {conn.status === "OK" ? (
          <CircleCheckIcon className="size-4 text-green-600" />
        ) : (
          <CircleAlertIcon className="size-4 text-destructive" />
        )}
        <span>
          Signed in as <strong>{conn.googleEmail}</strong>
        </span>
      </p>
      {conn.status === "ERROR" ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{conn.lastError ?? "Google stopped accepting our access."}</span>
            {reconnect}
          </AlertDescription>
        </Alert>
      ) : (
        // Works out of the box with the main calendar; picking other calendars is optional.
        <details className="group rounded-lg border text-sm">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 font-medium outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
            <ChevronRightIcon className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
            Calendar options
            <span className="font-normal text-muted-foreground">(optional)</span>
          </summary>
          <div className="border-t px-3 py-3">
            {calendars.isPending ? (
              <Skeleton className="h-24" />
            ) : calendars.isError ? (
              <p className="text-muted-foreground">Couldn&apos;t load your calendars: {calendars.error.message}</p>
            ) : (
              <CalendarChoices conn={conn} calendars={calendars.data} />
            )}
          </div>
        </details>
      )}
    </div>
  );
}

function CalendarChoices({ conn, calendars }: { conn: GoogleConnectionResponse; calendars: GoogleCalendarListItem[] }) {
  const { update } = useGoogleMutations();
  const targetId = useId();
  const primaryId = calendars.find((c) => c.primary)?.id ?? "primary";
  // "primary" is Google's alias for the main calendar; show it as the real calendar id.
  const normalize = (id: string) => (id === "primary" ? primaryId : id);
  const [busy, setBusy] = useState<string[]>(() => conn.busyCalendarIds.map(normalize));
  const [target, setTarget] = useState(() => normalize(conn.targetCalendarId ?? "primary"));
  const writable = calendars.filter((c) => c.accessRole === "owner" || c.accessRole === "writer");
  const dirty =
    target !== normalize(conn.targetCalendarId ?? "primary") ||
    busy.slice().sort().join() !== conn.busyCalendarIds.map(normalize).sort().join();

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Check these calendars for conflicts</legend>
        {calendars.map((c) => {
          const checked = busy.includes(c.id);
          return (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={checked}
                onCheckedChange={(v) => setBusy((prev) => (v === true ? [...prev, c.id] : prev.filter((x) => x !== c.id)))}
              />
              <span className="truncate">{c.summary}</span>
              {c.primary && <Badge variant="outline">Main</Badge>}
            </label>
          );
        })}
      </fieldset>
      <Field>
        <FieldLabel htmlFor={targetId}>Add new bookings to</FieldLabel>
        <Select value={target} onValueChange={setTarget}>
          <SelectTrigger id={targetId} className="w-full sm:w-80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {writable.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.summary}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Button
        className="self-start"
        disabled={!dirty || update.isPending}
        onClick={() =>
          update.mutate(
            { busyCalendarIds: busy, targetCalendarId: target },
            { onSuccess: () => toast.success("Calendar settings saved"), onError: (e) => toast.error(e.message) },
          )
        }
      >
        {update.isPending ? "Saving…" : "Save calendar settings"}
      </Button>
    </div>
  );
}

function ComingSoonCard({
  icon: Icon,
  title,
  description,
  connectLabel,
}: {
  icon: typeof CalendarDaysIcon;
  title: string;
  description: string;
  connectLabel: string;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Icon className="size-5" />
          </div>
          <div className="flex flex-col gap-1.5">
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <ConnectUnavailable label={connectLabel} />
      </CardContent>
    </Card>
  );
}
