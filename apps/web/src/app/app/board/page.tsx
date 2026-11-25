"use client";

import { PlusIcon, UploadIcon } from "lucide-react";
import { useState } from "react";
import { BoardSummary, BoardSummarySkeleton } from "@/components/crm/board-summary";
import { CreateLeadDialog } from "@/components/crm/create-lead-dialog";
import { ImportDialog } from "@/components/crm/import-dialog";
import { LockedLeadsNotice } from "@/components/billing/plan-gate";
import { KanbanBoard } from "@/components/crm/kanban-board";
import { LeadFilters, type LeadFilterValues } from "@/components/crm/lead-filters";
import { LeadSheet } from "@/components/crm/lead-sheet";
import { PageHeader } from "@/components/page-header";
import { useWorkspaceId } from "@/components/workspace-context";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsLimited } from "@/lib/billing-queries";
import { crmKeys, useBoard, usePipelines } from "@/lib/crm-queries";

export default function BoardPage() {
  const ws = useWorkspaceId();
  const pipelines = usePipelines();
  const [pipelineId, setPipelineId] = useState<string | null>(null);
  const [filters, setFilters] = useState<LeadFilterValues>({});
  const [openLead, setOpenLead] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ stageId?: string } | null>(null);
  const [importing, setImporting] = useState(false);
  // Trial over and unpaid: first few leads only, read-only.
  const limited = useIsLimited();

  const current =
    pipelines.data?.find((p) => p.id === pipelineId) ??
    pipelines.data?.find((p) => p.isDefault) ??
    pipelines.data?.[0];
  const board = useBoard(current?.id ?? null, filters);
  const queryKey = crmKeys.board(ws, current?.id ?? null, filters);
  const isEmpty = board.data && board.data.columns.every((c) => c.total === 0) && !Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        title="Board"
        description="Drag leads through your pipeline to qualify them."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {pipelines.data && pipelines.data.length > 1 && (
              <Select value={current?.id} onValueChange={setPipelineId}>
                <SelectTrigger className="w-44" aria-label="Pipeline">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pipelines.data.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {!limited && (
              <>
                <Button variant="outline" onClick={() => setImporting(true)}>
                  <UploadIcon />
                  Import
                </Button>
                <Button onClick={() => setAdding({})}>
                  <PlusIcon />
                  Add lead
                </Button>
              </>
            )}
          </div>
        }
      />
      {board.data && current ? <BoardSummary board={board.data} /> : <BoardSummarySkeleton />}
      <LeadFilters value={filters} onChange={setFilters} />
      <LockedLeadsNotice />

      {isEmpty && !limited && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed bg-card p-4 text-sm">
          <span className="text-muted-foreground">
            No leads yet. Add one by hand or import a CSV. Meta leads and bookings will land here automatically once
            connected.
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
              Import CSV
            </Button>
            <Button size="sm" onClick={() => setAdding({})}>
              Add lead
            </Button>
          </div>
        </div>
      )}

      {!board.data || !current ? (
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-96 w-72 shrink-0 rounded-2xl" />
          ))}
        </div>
      ) : (
        <KanbanBoard
          board={board.data}
          queryKey={queryKey}
          onOpenLead={setOpenLead}
          onAddLead={(stageId) => setAdding({ stageId })}
          readOnly={limited}
        />
      )}

      <LeadSheet leadId={openLead} onClose={() => setOpenLead(null)} />
      {pipelines.data && (
        <CreateLeadDialog
          key={`${current?.id}-${adding?.stageId ?? ""}`}
          open={!!adding}
          onOpenChange={(o) => !o && setAdding(null)}
          pipelines={pipelines.data}
          pipelineId={current?.id}
          stageId={adding?.stageId}
          onOpenLead={setOpenLead}
        />
      )}
      {pipelines.data && current && (
        <ImportDialog
          open={importing}
          onOpenChange={setImporting}
          pipelines={pipelines.data}
          pipelineId={current.id}
        />
      )}
    </>
  );
}
