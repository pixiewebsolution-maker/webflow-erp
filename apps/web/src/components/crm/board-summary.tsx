"use client";

import type { BoardResponse } from "@wtflo/shared";
import { LayersIcon, TargetIcon, TrophyIcon, WalletIcon } from "lucide-react";
import { AnimatedNumber } from "@/components/animated-number";
import { useMoney } from "@/components/crm/bits";
import { stageTones, TONE_BAR } from "@/components/crm/stage-tone";
import { NotchCard } from "@/components/dashboard/widgets";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Four tiles above the board, in the dashboard's style. Numbers follow the board as shown
 * (filters included) and roll to their new value when a card moves.
 */
export function BoardSummary({ board }: { board: BoardResponse }) {
  const money = useMoney();
  const tones = stageTones(board.columns);
  const open = board.columns.filter((c) => c.stage.kind === "OPEN");
  const won = board.columns.filter((c) => c.stage.kind === "WON");
  const lost = board.columns.filter((c) => c.stage.kind === "LOST");
  const sum = (cols: typeof open, key: "total" | "totalValue") => cols.reduce((n, c) => n + c[key], 0);

  const openCount = sum(open, "total");
  const wonCount = sum(won, "total");
  const lostCount = sum(lost, "total");
  const closed = wonCount + lostCount;
  const winRate = closed > 0 ? Math.round((wonCount / closed) * 100) : null;
  const allCount = openCount + closed;
  const busiest = open.find((c) => tones[c.stage.id] === "top");

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <Tile highlight icon={WalletIcon} title="Open pipeline" sub={`${plural(openCount, "open lead")} in ${board.pipeline.name}`}>
        <AnimatedNumber value={sum(open, "totalValue")} format={(n) => money(n) || money(0)} />
      </Tile>

      <Tile icon={TrophyIcon} title="Won" sub={plural(wonCount, "deal") + " closed"}>
        <AnimatedNumber value={sum(won, "totalValue")} format={(n) => money(n) || money(0)} />
      </Tile>

      <Tile
        icon={TargetIcon}
        title="Win rate"
        sub={closed > 0 ? `${wonCount} won · ${lostCount} lost` : "No closed deals yet"}
        bar={
          <div className="flex h-1.5 overflow-hidden rounded-full bg-chart-soft/60" aria-hidden>
            <div className="h-full rounded-full bg-lime transition-[width] duration-500" style={{ width: `${winRate ?? 0}%` }} />
          </div>
        }
      >
        {winRate === null ? "—" : `${winRate}%`}
      </Tile>

      <Tile
        icon={LayersIcon}
        title="Leads on board"
        sub={busiest ? `Most in ${busiest.stage.name}` : "Across every stage"}
        bar={
          // Each stage's share of the leads, coloured like the columns below.
          <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            {board.columns
              .filter((c) => c.total > 0)
              .map((c) => (
                <div
                  key={c.stage.id}
                  title={`${c.stage.name}: ${c.total}`}
                  className={cn("h-full transition-[flex-grow] duration-500", TONE_BAR[tones[c.stage.id]!])}
                  style={{ flexGrow: c.total, flexBasis: 0 }}
                />
              ))}
          </div>
        }
      >
        {allCount}
      </Tile>
    </div>
  );
}

function Tile({
  title,
  sub,
  icon,
  highlight,
  bar,
  children,
}: {
  title: string;
  sub: string;
  icon: typeof WalletIcon;
  highlight?: boolean;
  /** A thin bar between the number and the sub line. */
  bar?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <NotchCard icon={icon} highlight={highlight} className="min-h-[112px] gap-2.5 p-4">
      <span className={cn("pr-8 text-sm font-medium", highlight ? "text-highlight-foreground/90" : "text-foreground")}>{title}</span>
      <span className="mt-auto text-2xl leading-none font-semibold tracking-tight tabular-nums">{children}</span>
      {bar}
      <span className={cn("truncate text-xs", highlight ? "text-highlight-foreground/80" : "text-muted-foreground")}>{sub}</span>
    </NotchCard>
  );
}

export function BoardSummarySkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-[112px] rounded-2xl" />
      ))}
    </div>
  );
}
