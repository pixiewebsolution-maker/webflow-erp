"use client";

import {
  closestCenter,
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
  getFirstCollision,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQueryClient } from "@tanstack/react-query";
import type { BoardResponse, LeadSummary, StageResponse } from "@wtflo/shared";
import { ClockIcon, PlusIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AnimatedNumber } from "@/components/animated-number";
import { ScoreBadge, StageDot, TagChip, UserAvatar, timeAgo, useMoney } from "@/components/crm/bits";
import { stageTones, TONE_BAR, TONE_PILL, type StageTone } from "@/components/crm/stage-tone";
import { Button } from "@/components/ui/button";
import { useMoveLead } from "@/lib/crm-queries";
import { cn } from "@/lib/utils";

type Columns = Record<string, LeadSummary[]>;

function columnsOf(board: BoardResponse): Columns {
  return Object.fromEntries(board.columns.map((c) => [c.stage.id, c.leads]));
}

function findStage(id: UniqueIdentifier, cols: Columns): string | null {
  if (typeof id === "string" && id in cols) return id;
  return Object.keys(cols).find((k) => cols[k]!.some((l) => l.id === id)) ?? null;
}

/** Board copy with new column contents and adjusted counts/totals after a move. */
function applyMove(board: BoardResponse, cols: Columns, lead: LeadSummary, from: string, to: string): BoardResponse {
  return {
    ...board,
    columns: board.columns.map((c) => {
      const leads = (cols[c.stage.id] ?? c.leads).map((l) => (l.id === lead.id ? { ...l, stageId: to } : l));
      if (from === to) return { ...c, leads };
      const v = lead.value ?? 0;
      if (c.stage.id === from) return { ...c, leads, total: c.total - 1, totalValue: c.totalValue - v };
      if (c.stage.id === to) return { ...c, leads, total: c.total + 1, totalValue: c.totalValue + v };
      return { ...c, leads };
    }),
  };
}

// The card glides into its slot; the faded placeholder stays faded until it lands.
const dropAnimation: DropAnimation = {
  duration: 180,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: "0.4" } } }),
};

// Re-measure columns while dragging: cards move between them, so their sizes change.
const measuring = { droppable: { strategy: MeasuringStrategy.Always } };

/** Cards a column shows before it scrolls. */
const VISIBLE_CARDS = 5;

/**
 * Caps a column's card list at exactly five cards (measured, so it fits whatever the cards'
 * height); with more, the rest scroll inside the column. With five or fewer there is no cap.
 */
function useCardCap(count: number) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const last = el.children[VISIBLE_CARDS - 1] as HTMLElement | undefined;
      if (el.children.length <= VISIBLE_CARDS || !last) {
        el.style.maxHeight = "";
        return;
      }
      const pad = parseFloat(getComputedStyle(el).paddingBottom) || 0;
      el.style.maxHeight = `${last.offsetTop - el.offsetTop + last.offsetHeight + pad}px`;
    };
    const ro = new ResizeObserver(fit);
    const watch = () => {
      ro.disconnect();
      for (const child of el.children) ro.observe(child);
      fit();
    };
    watch();
    // Cards come and go while dragging; re-measure whenever the list changes.
    const mo = new MutationObserver(watch);
    mo.observe(el, { childList: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [count]);
  return ref;
}

export function KanbanBoard({
  board,
  queryKey,
  onOpenLead,
  onAddLead,
  readOnly = false,
}: {
  board: BoardResponse;
  /** Query key of the board, for optimistic updates. */
  queryKey: readonly unknown[];
  onOpenLead: (id: string) => void;
  onAddLead: (stageId: string) => void;
  /** No dragging and no adding (trial over and unpaid). Cards still open. */
  readOnly?: boolean;
}) {
  const qc = useQueryClient();
  const move = useMoveLead();
  // While dragging we work on a local copy; otherwise we render straight from the server data.
  const [dragCols, setDragCols] = useState<Columns | null>(null);
  const [active, setActive] = useState<LeadSummary | null>(null);
  // Right after a drop: the dropped layout, kept until the updated board data reaches us
  // (query updates arrive a moment later), so the card never flashes back to its old column.
  const [settled, setSettled] = useState<{ cols: Columns; board: BoardResponse } | null>(null);
  const fromStage = useRef<string | null>(null);
  // Columns as they were when the drag started, to tell whether anything actually moved.
  const startCols = useRef<Columns | null>(null);
  const cols = dragCols ?? (settled?.board === board ? settled.cols : columnsOf(board));

  // Collision detection runs outside React renders, so it reads the latest columns from a ref.
  const colsRef = useRef(cols);
  useEffect(() => {
    colsRef.current = cols;
  });
  const lastOverId = useRef<UniqueIdentifier | null>(null);
  const movedToNewColumn = useRef(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      movedToNewColumn.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [dragCols]);

  const sensors = useSensors(
    // A small movement threshold keeps simple clicks working (they open the lead).
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Space picks up/drops; Enter is left free to open the lead.
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
    }),
  );

  /**
   * Which column/card the dragged card is over. The column under the pointer wins; inside it,
   * the nearest card. Without this, cards flicker between columns near the edges: moving a card
   * changes the layout, which changes what is "closest", which moves it back.
   */
  const collisionDetection: CollisionDetection = useCallback((args) => {
    const current = colsRef.current;
    const pointer = pointerWithin(args);
    const hits = pointer.length > 0 ? pointer : rectIntersection(args);
    let overId = getFirstCollision(hits, "id");
    if (overId != null) {
      if (typeof overId === "string" && overId in current) {
        const ids = new Set<UniqueIdentifier>(current[overId]!.map((l) => l.id));
        if (ids.size > 0) {
          const nearest = closestCenter({
            ...args,
            droppableContainers: args.droppableContainers.filter((d) => ids.has(d.id)),
          });
          overId = nearest[0]?.id ?? overId;
        }
      }
      lastOverId.current = overId;
      return [{ id: overId }];
    }
    // Just moved to a new column: its layout isn't measured yet, so stay put for a frame.
    if (movedToNewColumn.current) lastOverId.current = args.active.id;
    return lastOverId.current ? [{ id: lastOverId.current }] : [];
  }, []);

  function reset() {
    setDragCols(null);
    setActive(null);
    fromStage.current = null;
    lastOverId.current = null;
  }

  function onDragStart({ active: a }: DragStartEvent) {
    const c = cols;
    const stage = findStage(a.id, c);
    fromStage.current = stage;
    startCols.current = c;
    setDragCols(c);
    setActive(stage ? (c[stage]!.find((l) => l.id === a.id) ?? null) : null);
  }

  /** Moving over another column: move the card into it right away so the gap follows the cursor. */
  function onDragOver({ active: a, over }: DragOverEvent) {
    if (!over) return;
    setDragCols((prev) => {
      if (!prev) return prev;
      const from = findStage(a.id, prev);
      const to = findStage(over.id, prev);
      if (!from || !to || from === to) return prev;
      const fromItems = [...prev[from]!];
      const index = fromItems.findIndex((l) => l.id === a.id);
      if (index < 0) return prev;
      const [item] = fromItems.splice(index, 1);
      const toItems = [...prev[to]!];
      let insertAt = toItems.length;
      if (over.id !== to) {
        const overIndex = toItems.findIndex((l) => l.id === over.id);
        const translated = a.rect.current.translated;
        // Only go below a card once the dragged card is fully past it, so it doesn't bounce.
        const below = !!translated && translated.top > over.rect.top + over.rect.height;
        insertAt = overIndex < 0 ? toItems.length : overIndex + (below ? 1 : 0);
      }
      toItems.splice(insertAt, 0, { ...item!, stageId: to });
      movedToNewColumn.current = true;
      return { ...prev, [from]: fromItems, [to]: toItems };
    });
  }

  async function onDragEnd({ active: a, over }: DragEndEvent) {
    const c = dragCols;
    const from = fromStage.current;
    const lead = active;
    if (!over || !c || !from || !lead) return reset();
    // The card is already in its new column (onDragOver); only its place within it may change.
    const to = findStage(a.id, c);
    if (!to) return reset();

    let list = c[to]!;
    const oldIndex = list.findIndex((l) => l.id === a.id);
    const overIndex = list.findIndex((l) => l.id === over.id);
    if (oldIndex >= 0 && overIndex >= 0 && oldIndex !== overIndex) list = arrayMove(list, oldIndex, overIndex);
    const finalCols = { ...c, [to]: list };
    const index = list.findIndex((l) => l.id === a.id);
    const aboveLeadId = list[index - 1]?.id ?? null;
    const belowLeadId = list[index + 1]?.id ?? null;

    const original = startCols.current?.[from] ?? [];
    const unchanged = from === to && original.map((l) => l.id).join() === list.map((l) => l.id).join();
    if (unchanged) return reset();

    // Show the drop right away so nothing snaps back while we save. A board refresh still in
    // flight (from an earlier move) would overwrite it with old data, so cancel that first.
    setDragCols(finalCols);
    await qc.cancelQueries({ queryKey: ["board"] });
    qc.setQueryData<BoardResponse>(queryKey, (prev) => (prev ? applyMove(prev, finalCols, lead, from, to) : prev));
    setSettled({ cols: finalCols, board });
    reset();
    move.mutate(
      { id: lead.id, stageId: to, aboveLeadId, belowLeadId },
      { onError: (e) => toast.error(`Couldn't move ${lead.name}: ${e.message}`) },
    );
  }

  const activeStage = active ? findStage(active.id, cols) : null;
  const tones = stageTones(board.columns);
  const mostLeads = Math.max(1, ...board.columns.map((c) => c.total));

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      measuring={measuring}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={reset}
    >
      {/* Only the board scrolls sideways; each column shows up to five cards, then scrolls on its own. */}
      <div className="-mx-4 flex gap-3 overflow-x-auto overflow-y-hidden px-4 pb-3 md:-mx-8 md:px-8">
        {board.columns.map((col) => (
          <BoardColumn
            key={col.stage.id}
            stage={col.stage}
            leads={cols[col.stage.id] ?? []}
            total={col.total}
            totalValue={col.totalValue}
            hasMore={col.hasMore}
            tone={tones[col.stage.id]!}
            share={col.total / mostLeads}
            highlighted={activeStage === col.stage.id}
            readOnly={readOnly}
            onOpenLead={onOpenLead}
            onAddLead={() => onAddLead(col.stage.id)}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={dropAnimation}>{active ? <LeadCard lead={active} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}

function BoardColumn({
  stage,
  leads,
  total,
  totalValue,
  hasMore,
  tone,
  share,
  highlighted,
  readOnly,
  onOpenLead,
  onAddLead,
}: {
  stage: StageResponse;
  leads: LeadSummary[];
  total: number;
  totalValue: number;
  hasMore: boolean;
  tone: StageTone;
  /** This column's lead count against the busiest column (0–1), for the bar under the header. */
  share: number;
  /** The dragged card is currently in this column. */
  highlighted: boolean;
  readOnly: boolean;
  onOpenLead: (id: string) => void;
  onAddLead: () => void;
}) {
  // The whole column is the drop target, header included.
  const { setNodeRef } = useDroppable({ id: stage.id });
  const money = useMoney();
  const listRef = useCardCap(leads.length);
  return (
    <section
      ref={setNodeRef}
      aria-label={`${stage.name}, ${total} lead${total === 1 ? "" : "s"}`}
      className={cn(
        "flex w-72 shrink-0 flex-col rounded-2xl border border-border/70 bg-card shadow-card transition-[border-color,box-shadow] duration-150",
        highlighted && "border-primary/40 ring-3 ring-primary/15",
      )}
    >
      <header className="flex flex-col gap-2.5 px-3.5 pt-3.5 pb-3">
        <div className="flex items-center gap-2">
          <StageDot color={stage.color} />
          <h2 className="truncate text-sm font-semibold">{stage.name}</h2>
          <span className={cn("rounded-full px-1.5 py-0.5 text-[11px] leading-none font-semibold tabular-nums", TONE_PILL[tone])}>
            {total}
          </span>
          {!readOnly && (
            <Button
              size="icon"
              variant="ghost"
              className="ml-auto size-7 rounded-full text-muted-foreground hover:text-foreground"
              onClick={onAddLead}
              aria-label={`Add lead to ${stage.name}`}
            >
              <PlusIcon className="size-4" />
            </Button>
          )}
        </div>
        {/* Rolls to the new total when a card moves in or out. */}
        <AnimatedNumber
          value={totalValue}
          format={(n) => money(n, true) || money(0, true)}
          className={cn(
            "text-xl leading-6 font-semibold tracking-tight tabular-nums transition-colors",
            totalValue === 0 && "text-subtle-foreground",
          )}
        />
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div
            className={cn("h-full rounded-full transition-[width] duration-500", TONE_BAR[tone])}
            style={{ width: `${Math.max(share > 0 ? 6 : 0, share * 100)}%` }}
          />
        </div>
      </header>
      <SortableContext id={stage.id} items={leads.map((l) => l.id)} strategy={verticalListSortingStrategy}>
        {/* Gutter space is always reserved, so a scrollbar appearing mid-drag never squeezes the cards. */}
        {/* Up to five cards show at once; more scroll inside the column (see useCardCap). */}
        <div ref={listRef} className="flex min-h-24 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto px-3 pb-3 [scrollbar-gutter:stable] [scrollbar-width:thin]">
          {leads.map((lead) => (
            <SortableLeadCard key={lead.id} lead={lead} disabled={readOnly} onOpen={() => onOpenLead(lead.id)} />
          ))}
          {leads.length === 0 && !readOnly && (
            <p className="rounded-xl border border-dashed bg-canvas/50 p-4 text-center text-xs text-muted-foreground">Drop leads here</p>
          )}
          {hasMore && (
            <p className="px-1 py-2 text-center text-xs text-muted-foreground">
              Showing {leads.length} of {total}. Use Leads to see all.
            </p>
          )}
        </div>
      </SortableContext>
    </section>
  );
}

function SortableLeadCard({ lead, disabled, onOpen }: { lead: LeadSummary; disabled: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: lead.id, disabled });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        // No text selection: a press-and-move that doesn't become a drag shouldn't highlight text.
        "touch-manipulation rounded-xl outline-none select-none focus-visible:ring-2 focus-visible:ring-ring",
        isDragging && "opacity-40",
      )}
      {...attributes}
      {...listeners}
      aria-roledescription="Lead card. Press space to pick up, arrow keys to move, enter to open."
      onClick={onOpen}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e);
        if (e.key === "Enter") onOpen();
      }}
    >
      <LeadCard lead={lead} />
    </div>
  );
}

function LeadCard({ lead, overlay }: { lead: LeadSummary; overlay?: boolean }) {
  const money = useMoney();
  const subtitle = lead.company ?? lead.email ?? lead.phone;
  return (
    <article
      className={cn(
        "flex cursor-pointer flex-col gap-2.5 rounded-xl border border-border/60 bg-canvas/70 p-3 text-left transition-[border-color,background-color,box-shadow] duration-150 hover:border-primary/30 hover:bg-card hover:shadow-card",
        overlay && "rotate-1 cursor-grabbing border-primary/30 bg-card shadow-pop",
      )}
    >
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold">{lead.name}</span>
          {subtitle && <span className="truncate text-xs text-muted-foreground">{subtitle}</span>}
        </div>
        {/* A score of 0 just means no scoring rule matched; showing it on every card is noise. */}
        {lead.score !== 0 && <ScoreBadge score={lead.score} />}
      </div>
      {lead.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {lead.tags.slice(0, 2).map((t) => (
            <TagChip key={t.id} tag={t} />
          ))}
          {lead.tags.length > 2 && <span className="text-xs text-muted-foreground">+{lead.tags.length - 2}</span>}
        </div>
      )}
      <div className="flex items-center gap-2">
        {lead.value !== null && <span className="text-[15px] leading-none font-semibold tracking-tight tabular-nums">{money(lead.value, true)}</span>}
        <span
          title="Time in this stage"
          className="ml-auto inline-flex items-center gap-1 rounded-full bg-card px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums ring-1 ring-border/70"
        >
          <ClockIcon className="size-3" />
          {timeAgo(lead.stageEnteredAt)}
        </span>
        <UserAvatar user={lead.owner} />
      </div>
    </article>
  );
}
