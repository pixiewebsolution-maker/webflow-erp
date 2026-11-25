"use client";

import type { MetaConnectionResponse, MetaPageResponse } from "@wtflo/shared";
import {
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  MegaphoneIcon,
  RefreshCwIcon,
} from "lucide-react";
import { useId } from "react";
import { toast } from "sonner";
import { useIsAdmin } from "@/components/workspace-context";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useMetaConnection, useMetaMutations } from "@/lib/meta-queries";
import { ConnectUnavailable } from "./connect-unavailable";
import { MetaFormRow } from "./meta-form-row";
import { formatDay, useNow, useOrigin } from "./meta-time";

const EXPIRY_WARNING_MS = 14 * 86_400_000;

export function MetaLeadAdsCard() {
  const conn = useMetaConnection();
  const isAdmin = useIsAdmin();
  const data = conn.data;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <MegaphoneIcon className="size-5" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <CardTitle className="flex flex-wrap items-center gap-2">
              Meta lead ads
              <StatusBadge data={data} />
            </CardTitle>
            <CardDescription>
              Connect once and leads from your Facebook and Instagram lead forms land on your board in seconds, with every
              answer saved on the lead.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!data ? (
          conn.isError ? (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertDescription>Couldn&apos;t load the Facebook connection: {conn.error.message}</AlertDescription>
            </Alert>
          ) : (
            <Skeleton className="h-16" />
          )
        ) : !data.available ? (
          <ConnectUnavailable
            label="Connect Facebook"
            note="Meanwhile, you can import leads from a CSV file."
            developerNotes={
              <>
                <p>
                  Add <Code>META_APP_ID</Code> and <Code>META_APP_SECRET</Code> to the API settings to switch this on for
                  every client. Full steps: <Code>docs/05-server-setup.md</Code>.
                </p>
                <MetaSetupHelp />
              </>
            }
          />
        ) : !data.connected ? (
          <NotConnected isAdmin={isAdmin} />
        ) : (
          <Connected data={data} isAdmin={isAdmin} />
        )}
      </CardContent>
    </Card>
  );
}

function StatusBadge({ data }: { data: MetaConnectionResponse | undefined }) {
  if (!data) return null;
  // Not switched on yet: the greyed-out Connect button already says "Coming soon".
  if (!data.available) return null;
  if (!data.connected) return <Badge variant="outline">Not connected</Badge>;
  if (data.status === "ERROR") return <Badge variant="destructive">Needs reconnecting</Badge>;
  return <Badge variant="secondary">Connected</Badge>;
}

function ConnectButton({ label, variant }: { label: string; variant?: "default" | "outline" }) {
  const { connect } = useMetaMutations();
  return (
    <Button
      variant={variant}
      onClick={() => connect.mutate(undefined, { onError: (e) => toast.error(e.message) })}
      disabled={connect.isPending}
    >
      {/* After success the browser is leaving for Facebook, so keep the pending label. */}
      {connect.isPending || connect.isSuccess ? "Opening Facebook…" : label}
    </Button>
  );
}

function NotConnected({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted-foreground">
        Sign in with Facebook and choose your Pages. That&apos;s it: new leads from their lead forms land on your board
        right away. You can turn any Page or form off later.
      </p>
      {isAdmin ? (
        <ConnectButton label="Connect Facebook" />
      ) : (
        <p className="text-sm">Ask an owner or admin to connect Facebook.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Connected

function Connected({ data, isAdmin }: { data: MetaConnectionResponse; isAdmin: boolean }) {
  const { sync } = useMetaMutations();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-sm">
          {data.status === "ERROR" ? (
            <CircleAlertIcon className="size-4 shrink-0 text-destructive" />
          ) : (
            <CircleCheckIcon className="size-4 shrink-0 text-green-600" />
          )}
          <span className="min-w-0 break-words">
            Connected as <strong>{data.fbUserName ?? "a Facebook user"}</strong>
          </span>
        </p>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                sync.mutate(undefined, {
                  onSuccess: () => toast.success("Pages refreshed"),
                  onError: (e) => toast.error(e.message),
                })
              }
              disabled={sync.isPending}
            >
              <RefreshCwIcon className={sync.isPending ? "animate-spin" : undefined} />
              {sync.isPending ? "Refreshing…" : "Refresh Pages"}
            </Button>
            <DisconnectButton />
          </div>
        )}
      </div>

      {data.status === "ERROR" ? (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-words">
              {data.lastError ?? "Facebook stopped accepting our access. Reconnect to keep receiving leads."}
            </span>
            {isAdmin && <ConnectButton label="Reconnect" variant="outline" />}
          </AlertDescription>
        </Alert>
      ) : (
        data.tokenExpiresAt && <ExpiryWarning expiresAt={data.tokenExpiresAt} isAdmin={isAdmin} />
      )}

      <PagesList pages={data.pages} isAdmin={isAdmin} />
    </div>
  );
}

function ExpiryWarning({ expiresAt, isAdmin }: { expiresAt: string; isAdmin: boolean }) {
  const now = useNow();
  const expires = Date.parse(expiresAt);
  if (!now || expires - now > EXPIRY_WARNING_MS) return null;
  const expired = expires <= now;

  return (
    <Alert>
      <ClockIcon />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0">
          Your Facebook login {expired ? "expired" : "expires"} on {formatDay(expiresAt)}. Leads keep arriving from the
          Pages already connected, but {isAdmin ? "reconnect" : "an owner or admin needs to reconnect"} to add new Pages
          or forms.
        </span>
        {isAdmin && <ConnectButton label="Reconnect" variant="outline" />}
      </AlertDescription>
    </Alert>
  );
}

function DisconnectButton() {
  const { disconnect } = useMetaMutations();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={disconnect.isPending}>
          Disconnect
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Disconnect Facebook?</AlertDialogTitle>
          <AlertDialogDescription>
            New leads from your Facebook and Instagram lead forms stop arriving in this workspace. Leads already on your
            board stay where they are.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() =>
              disconnect.mutate(undefined, {
                onSuccess: () => toast.success("Facebook disconnected"),
                onError: (e) => toast.error(e.message),
              })
            }
          >
            Disconnect
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------------------------------------------------------------- Pages

function PagesList({ pages, isAdmin }: { pages: MetaPageResponse[]; isAdmin: boolean }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-sm font-medium">
        Facebook Pages
      </h3>
      {pages.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No Pages found. Make sure you gave access to your Pages when connecting{isAdmin ? ", then Refresh Pages" : ""}.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {pages.map((p) => (
            <PageRow key={p.id} page={p} isAdmin={isAdmin} />
          ))}
        </ul>
      )}
    </section>
  );
}

function PageRow({ page, isAdmin }: { page: MetaPageResponse; isAdmin: boolean }) {
  const { setSubscribed, syncForms } = useMetaMutations();
  const switchId = useId();
  const formsId = useId();

  const toggle = (subscribed: boolean) =>
    setSubscribed.mutate(
      { pageId: page.id, subscribed },
      {
        onSuccess: () =>
          toast.success(subscribed ? `Receiving leads from ${page.name}` : `Stopped receiving leads from ${page.name}`),
        onError: (e) => toast.error(e.message),
      },
    );

  return (
    <li className="rounded-lg border">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-3">
        <span className="min-w-0 font-medium break-words">{page.name}</span>
        {isAdmin ? (
          <div className="flex items-center gap-2">
            <Label htmlFor={switchId} className="font-normal">
              Receive leads
            </Label>
            <Switch
              id={switchId}
              checked={page.subscribed}
              onCheckedChange={toggle}
              disabled={setSubscribed.isPending}
              aria-controls={page.subscribed ? formsId : undefined}
            />
          </div>
        ) : (
          <Badge variant={page.subscribed ? "secondary" : "outline"}>
            {page.subscribed ? "Receiving leads" : "Not receiving leads"}
          </Badge>
        )}
      </div>

      {page.lastError && (
        <div className="px-3 pb-3">
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertDescription className="break-words">{page.lastError}</AlertDescription>
          </Alert>
        </div>
      )}

      {page.subscribed && (
        <div id={formsId} className="flex flex-col gap-3 border-t bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-medium">Lead forms</h4>
            {isAdmin && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  syncForms.mutate(page.id, {
                    onSuccess: () => toast.success("Forms refreshed"),
                    onError: (e) => toast.error(e.message),
                  })
                }
                disabled={syncForms.isPending}
              >
                <RefreshCwIcon className={syncForms.isPending ? "animate-spin" : undefined} />
                {syncForms.isPending ? "Refreshing…" : "Refresh forms"}
              </Button>
            )}
          </div>
          {page.forms.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No lead forms on this Page yet. Create one in Meta Ads Manager
              {isAdmin ? ", then Refresh forms." : "."}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {page.forms.map((f) => (
                <MetaFormRow key={f.id} form={f} isAdmin={isAdmin} />
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- Setup help

const PERMISSIONS = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_metadata",
  "pages_manage_ads",
  "leads_retrieval",
  "business_management",
];

function MetaSetupHelp() {
  const origin = useOrigin();
  return (
    <details className="group rounded-lg border text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 font-medium outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
        Set up the Meta app
      </summary>
      <div className="flex flex-col gap-3 border-t px-3 py-3 text-muted-foreground">
        <p>Create one Meta app (developers.facebook.com) for Wtflo and fill in these settings:</p>
        <ol className="flex list-decimal flex-col gap-3 pl-5">
          <li>
            <span className="text-foreground">Webhooks</span> → subscribe the <strong>Page</strong> object to the{" "}
            <Code>leadgen</Code> field. Callback URL: your API domain followed by <Code>/v1/webhooks/meta</Code>, e.g.{" "}
            <Code>https://api.example.com/v1/webhooks/meta</Code>. Verify token: the value of{" "}
            <Code>META_WEBHOOK_VERIFY_TOKEN</Code> in the server config.
          </li>
          <li>
            <span className="text-foreground">Facebook Login for Business</span> → valid OAuth redirect URI:{" "}
            <Code>{origin ? `${origin}/api/v1/integrations/meta/callback` : "…/api/v1/integrations/meta/callback"}</Code>
          </li>
          <li>
            <span className="text-foreground">Permissions</span>:{" "}
            {PERMISSIONS.map((p, i) => (
              <span key={p}>
                <Code>{p}</Code>
                {i < PERMISSIONS.length - 1 ? ", " : ""}
              </span>
            ))}
          </li>
          <li>
            <span className="text-foreground">App Review and Business Verification</span> are needed before other agencies
            (people who aren&apos;t admins, developers or testers of the app) can connect.
          </li>
        </ol>
      </div>
    </details>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs break-all text-foreground">{children}</code>;
}
