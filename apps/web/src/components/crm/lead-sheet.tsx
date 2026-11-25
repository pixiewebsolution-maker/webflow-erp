"use client";

import { ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { LeadDetailView } from "@/components/crm/lead-detail";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useLead } from "@/lib/crm-queries";

/**
 * Pop-up showing one lead (opened from the board and the leads list). Pass null to close.
 * The header stays put while the details scroll inside.
 */
export function LeadSheet({ leadId, onClose }: { leadId: string | null; onClose: () => void }) {
  const lead = useLead(leadId);
  return (
    <Dialog open={!!leadId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop sm:max-w-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 py-3 pr-12 pl-5">
          <div className="min-w-0">
            <DialogTitle className="truncate text-sm font-medium text-muted-foreground">Lead</DialogTitle>
            <DialogDescription className="sr-only">
              Details, activity and tasks for {lead.data?.name ?? "this lead"}
            </DialogDescription>
          </div>
          {leadId && (
            <Button asChild size="sm" variant="ghost">
              <Link href={`/app/leads/${leadId}`}>
                <ExternalLinkIcon />
                Open page
              </Link>
            </Button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {leadId && <LeadDetailView leadId={leadId} onDeleted={onClose} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
