import type { BoardColumn } from "@wtflo/shared";

/**
 * How a stage is coloured, matching "Pipeline by stage" on the dashboard: the busiest open stage
 * in solid blue, other open stages in soft blue, Won in lime, Lost in grey.
 */
export type StageTone = "top" | "open" | "won" | "lost";

export function stageTones(columns: BoardColumn[]): Record<string, StageTone> {
  const open = columns.filter((c) => c.stage.kind === "OPEN");
  const busiest = open.reduce<BoardColumn | null>((b, c) => (!b || c.total > b.total ? c : b), null);
  return Object.fromEntries(
    columns.map((c) => [
      c.stage.id,
      c.stage.kind === "WON"
        ? "won"
        : c.stage.kind === "LOST"
          ? "lost"
          : busiest && busiest.total > 0 && c.stage.id === busiest.stage.id
            ? "top"
            : "open",
    ]),
  );
}

export const TONE_BAR: Record<StageTone, string> = {
  top: "bg-[linear-gradient(90deg,var(--chart-1),color-mix(in_oklch,var(--chart-1),white_25%))]",
  open: "bg-chart-soft",
  won: "bg-lime",
  lost: "bg-muted-foreground/30",
};

export const TONE_PILL: Record<StageTone, string> = {
  top: "bg-primary text-primary-foreground",
  open: "bg-primary-soft text-primary",
  won: "bg-lime text-lime-foreground",
  lost: "bg-muted text-muted-foreground",
};
