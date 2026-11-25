"use client";

import type { ListLeadsQuery, StageKind } from "@wtflo/shared";
import { ArrowDownIcon, ArrowUpIcon, DownloadIcon, PlusIcon, UploadIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ScoreBadge, SourceLabel, StageDot, UserAvatar, initialsOf, timeAgoLabel, useMoney } from "@/components/crm/bits";
import { CreateLeadDialog } from "@/components/crm/create-lead-dialog";
import { ImportDialog } from "@/components/crm/import-dialog";
import { LeadFilters, type LeadFilterValues } from "@/components/crm/lead-filters";
import { LeadSheet } from "@/components/crm/lead-sheet";
import { MemberSelect, StageSelect } from "@/components/crm/pickers";
import { LockedLeadsNotice } from "@/components/billing/plan-gate";
import { PageHeader } from "@/components/page-header";
import { useIsAdmin, useWorkspaceId } from "@/components/workspace-context";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useIsLimited } from "@/lib/billing-queries";
import { downloadLeadsCsv, useBulkLeads, useLeads, usePipelines, useTags } from "@/lib/crm-queries";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;
const ALL = "__all__";
type Sort = ListLeadsQuery["sort"];

/** Stage pill colours, as on the dashboard: Won in lime, Lost greyed out. */
const STAGE_PILL: Record<StageKind, string> = {
  OPEN: "bg-muted/80 text-foreground",
  WON: "bg-lime text-lime-foreground",
  LOST: "bg-muted text-muted-foreground",
};

function SortHead({
  k,
  sort,
  order,
  onSort,
  children,
  className,
}: {
  k: Sort;
  sort: Sort;
  order: "asc" | "desc";
  onSort: (k: Sort) => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <TableHead className={className} aria-sort={sort === k ? (order === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => onSort(k)} className="inline-flex items-center gap-1 hover:text-foreground">
        {children}
        {sort === k && (order === "asc" ? <ArrowUpIcon className="size-3" /> : <ArrowDownIcon className="size-3" />)}
      </button>
    </TableHead>
  );
}

export default function LeadsPage() {
  const ws = useWorkspaceId();
  const isAdmin = useIsAdmin();
  const money = useMoney();
  const pipelines = usePipelines();
  const tags = useTags();
  const bulk = useBulkLeads();

  const [filters, setFilters] = useState<LeadFilterValues>({});
  const [pipelineId, setPipelineId] = useState<string | undefined>();
  const [sort, setSort] = useState<Sort>("createdAt");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Trial over and unpaid: first few leads only, nothing can be changed.
  const limited = useIsLimited();
  const [openLead, setOpenLead] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const query = { ...filters, pipelineId, sort, order, page, pageSize: PAGE_SIZE };
  const leads = useLeads(query);

  const stageById = useMemo(
    () => new Map((pipelines.data ?? []).flatMap((p) => p.stages.map((s) => [s.id, { ...s, pipelineName: p.name }]))),
    [pipelines.data],
  );
  const multiPipeline = (pipelines.data?.length ?? 0) > 1;

  // Any filter change goes back to page 1 and clears the selection.
  const changeFilters = (f: LeadFilterValues) => {
    setFilters(f);
    setPage(1);
    setSelected(new Set());
  };

  const toggleSort = (key: Sort) => {
    if (sort === key) setOrder(order === "asc" ? "desc" : "asc");
    else {
      setSort(key);
      setOrder(key === "name" ? "asc" : "desc");
    }
    setPage(1);
  };

  const items = leads.data?.items ?? [];
  const allOnPage = items.length > 0 && items.every((l) => selected.has(l.id));
  const ids = [...selected];

  async function runBulk(input: Parameters<typeof bulk.mutateAsync>[0], done: string) {
    try {
      const res = await bulk.mutateAsync(input);
      toast.success(`${res.updated} ${res.updated === 1 ? "lead" : "leads"} ${done}`);
      setSelected(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Bulk action failed");
    }
  }

  async function exportCsv() {
    if (!ws) return;
    setExporting(true);
    try {
      await downloadLeadsCsv({ ...filters, pipelineId }, ws);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }


  const total = leads.data?.total ?? 0;
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  return (
    <>
      <PageHeader
        title="Leads"
        description="Every lead from Meta, your booking page, imports and manual entry."
        actions={
          !limited && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportCsv} disabled={exporting}>
              <DownloadIcon />
              {exporting ? "Exporting…" : "Export"}
            </Button>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <UploadIcon />
              Import
            </Button>
            <Button onClick={() => setAdding(true)}>
              <PlusIcon />
              Add lead
            </Button>
          </div>
          )
        }
      />
      <LockedLeadsNotice />

      {/* Filters, table and paging share one white panel, like the dashboard's panels. */}
      <section aria-label="Leads list" className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
      <LeadFilters value={filters} onChange={changeFilters}>
        {multiPipeline && (
          <Select
            value={pipelineId ?? ALL}
            onValueChange={(v) => {
              setPipelineId(v === ALL ? undefined : v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[9.5rem]" aria-label="Pipeline">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All pipelines</SelectItem>
              {pipelines.data?.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </LeadFilters>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary-soft/60 p-2 text-sm">
          <span className="px-2 font-medium">{selected.size} selected</span>
          <div className="w-44">
            <MemberSelect
              size="sm"
              value={null}
              placeholder="Assign to…"
              allowUnassigned={false}
              onChange={(ownerId) => runBulk({ action: "assign", ids, ownerId }, "assigned")}
            />
          </div>
          {pipelines.data && (
            <div className="w-44">
              <StageSelect
                size="sm"
                pipelines={pipelines.data}
                value={null}
                placeholder="Move to…"
                onChange={(stageId) => runBulk({ action: "move", ids, stageId }, "moved")}
              />
            </div>
          )}
          {(tags.data?.length ?? 0) > 0 && (
            <Select value="" onValueChange={(tagId) => runBulk({ action: "addTag", ids, tagId }, "tagged")}>
              <SelectTrigger size="sm" className="w-36" aria-label="Add tag">
                <SelectValue placeholder="Add tag…" />
              </SelectTrigger>
              <SelectContent>
                {tags.data?.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    <span className="size-2 rounded-full" style={{ backgroundColor: t.color }} />
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {isAdmin && (
            <Button size="sm" variant="destructive" onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </div>
      )}

      <div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allOnPage}
                  aria-label="Select all on this page"
                  onCheckedChange={(c) =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      for (const l of items) {
                        if (c === true) next.add(l.id);
                        else next.delete(l.id);
                      }
                      return next;
                    })
                  }
                />
              </TableHead>
              <SortHead k="name" sort={sort} order={order} onSort={toggleSort}>Name</SortHead>
              <TableHead>Stage</TableHead>
              <TableHead className="hidden md:table-cell">Owner</TableHead>
              <TableHead className="hidden lg:table-cell">Source</TableHead>
              <SortHead k="score" className="w-20" sort={sort} order={order} onSort={toggleSort}>Score</SortHead>
              <SortHead k="value" className="hidden w-28 sm:table-cell" sort={sort} order={order} onSort={toggleSort}>Value</SortHead>
              <SortHead k="createdAt" className="hidden w-24 md:table-cell" sort={sort} order={order} onSort={toggleSort}>Added</SortHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {leads.isPending
              ? [0, 1, 2, 3, 4].map((i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={8}>
                      <Skeleton className="h-8" />
                    </TableCell>
                  </TableRow>
                ))
              : items.map((l) => {
                  const stage = stageById.get(l.stageId);
                  return (
                    <TableRow
                      key={l.id}
                      className={cn("cursor-pointer", selected.has(l.id) && "bg-muted/40")}
                      onClick={() => setOpenLead(l.id)}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selected.has(l.id)}
                          aria-label={`Select ${l.name}`}
                          onCheckedChange={(c) =>
                            setSelected((prev) => {
                              const next = new Set(prev);
                              if (c === true) next.add(l.id);
                              else next.delete(l.id);
                              return next;
                            })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary sm:flex">
                            {initialsOf(l.name)}
                          </span>
                          <div className="flex min-w-0 flex-col">
                            <span className="truncate font-medium">{l.name}</span>
                            <span className="truncate text-xs text-muted-foreground">
                              {[l.company, l.email ?? l.phone].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {stage && (
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
                                STAGE_PILL[stage.kind],
                              )}
                            >
                              <StageDot color={stage.color} />
                              {stage.name}
                            </span>
                            {multiPipeline && !pipelineId && (
                              <span className="text-xs text-muted-foreground">{stage.pipelineName}</span>
                            )}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <span className="inline-flex items-center gap-2 text-sm">
                          <UserAvatar user={l.owner} />
                          <span className="truncate">{l.owner?.name ?? "Unassigned"}</span>
                        </span>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        <SourceLabel source={l.source} />
                      </TableCell>
                      <TableCell>
                        <ScoreBadge score={l.score} />
                      </TableCell>
                      <TableCell className="hidden text-sm font-medium tabular-nums sm:table-cell">{money(l.value)}</TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                        {timeAgoLabel(l.createdAt)}
                      </TableCell>
                    </TableRow>
                  );
                })}
            {!leads.isPending && items.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {Object.values(filters).some(Boolean) || pipelineId
                    ? "No leads match these filters."
                    : "No leads yet. Add one or import a CSV."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {total > 0 && (
        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-4 text-sm text-muted-foreground">
          <span>
            {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button size="sm" variant="outline" disabled={to >= total} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
      </section>

      <LeadSheet leadId={openLead} onClose={() => setOpenLead(null)} />
      {pipelines.data && (
        <CreateLeadDialog
          open={adding}
          onOpenChange={setAdding}
          pipelines={pipelines.data}
          pipelineId={pipelineId}
          onCreated={setOpenLead}
          onOpenLead={setOpenLead}
        />
      )}
      {pipelines.data && pipelines.data.length > 0 && (
        <ImportDialog
          open={importing}
          onOpenChange={setImporting}
          pipelines={pipelines.data}
          pipelineId={pipelineId ?? pipelines.data.find((p) => p.isDefault)?.id ?? pipelines.data[0]!.id}
        />
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} leads?</AlertDialogTitle>
            <AlertDialogDescription>They&apos;ll be removed from the board and lists.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => runBulk({ action: "delete", ids }, "deleted")}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
