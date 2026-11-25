"use client";

import type { WorkspaceSummary } from "@wtflo/shared";
import { AppSidebar } from "@/components/app-sidebar";
import { AppTopbar } from "@/components/app-topbar";
import { TrialBanner } from "@/components/billing/trial-banner";
import { VerifyEmailBanner } from "@/components/verify-email-banner";
import { WorkspaceProvider } from "@/components/workspace-context";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ApiError } from "@/lib/api";
import { useMe } from "@/lib/queries";

const NO_WORKSPACES: WorkspaceSummary[] = [];

/**
 * Dashboard shell. It renders immediately (pages show their own loading skeletons) instead of
 * waiting for the user to load: navigation feels instant, and Next.js can prerender the shell.
 * Workspace data loads once /me arrives; a 401 sends the user to /login (see Providers).
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const unauthorized = me.error instanceof ApiError && me.error.status === 401;

  return (
    <WorkspaceProvider workspaces={me.data?.workspaces ?? NO_WORKSPACES}>
      <SidebarProvider>
        <AppSidebar />
        {/* min-w-0 lets wide content (the board) scroll inside the page instead of widening it;
            overflow-x-clip stops anything from making the whole page scroll sideways (clip, not
            hidden, so the sticky top bar keeps working). Only the board scrolls sideways. */}
        <SidebarInset className="min-w-0 overflow-x-clip bg-canvas">
          <AppTopbar me={me.data ?? null} />
          {me.isError && !unauthorized && (
            <Alert variant="destructive" className="m-4 mb-0 w-auto md:mx-8">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>{me.error.message}</span>
                <Button size="sm" variant="outline" onClick={() => me.refetch()}>
                  Try again
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {me.data && <TrialBanner />}
          {me.data && !me.data.emailVerified && <VerifyEmailBanner email={me.data.email} />}
          <main className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-8 md:py-8">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </WorkspaceProvider>
  );
}
