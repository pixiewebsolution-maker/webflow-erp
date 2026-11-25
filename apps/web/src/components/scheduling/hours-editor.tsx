"use client";

import type { TimeInterval } from "@wtflo/shared";
import { PlusIcon, XIcon } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatClock, fromMinutes, quarterHours, toMinutes } from "./time";

const DAY_END = 24 * 60;

/** Same checks as the API: end after start, no overlaps. Returns a message or null. */
export function rangesProblem(ranges: TimeInterval[]): string | null {
  if (ranges.some((r) => toMinutes(r.start) >= toMinutes(r.end))) return "End time must be after start time";
  const sorted = [...ranges].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  if (sorted.some((r, i) => i > 0 && toMinutes(sorted[i - 1]!.end) > toMinutes(r.start))) return "Time ranges overlap";
  return null;
}

/** A sensible next range: an hour after the last one (09:00–17:00 when there is none). */
export function nextRange(ranges: TimeInterval[]): TimeInterval | null {
  if (!ranges.length) return { start: "09:00", end: "17:00" };
  const lastEnd = Math.max(...ranges.map((r) => toMinutes(r.end)));
  if (lastEnd > DAY_END - 30) return null;
  const start = Math.max(lastEnd, Math.min(lastEnd + 60, DAY_END - 60));
  return { start: fromMinutes(start), end: fromMinutes(Math.min(start + 60, DAY_END)) };
}

function TimeSelect({
  value,
  onChange,
  end,
  label,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  /** End times run 00:15 … 24:00, start times 00:00 … 23:45. */
  end?: boolean;
  label: string;
  disabled?: boolean;
}) {
  const options = useMemo(() => {
    const list = end ? quarterHours(true).slice(1) : quarterHours(false);
    return list.includes(value) ? list : [...list, value].sort((a, b) => toMinutes(a) - toMinutes(b));
  }, [end, value]);
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger size="sm" aria-label={label} className="w-[6.75rem] shrink-0 tabular-nums">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map((t) => (
          <SelectItem key={t} value={t} className="tabular-nums">
            {formatClock(t)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** One or more time ranges with add / remove. */
export function RangesEditor({
  ranges,
  onChange,
  label,
  disabled,
}: {
  ranges: TimeInterval[];
  onChange: (ranges: TimeInterval[]) => void;
  /** Used in accessible names, e.g. "Monday". */
  label: string;
  disabled?: boolean;
}) {
  const next = nextRange(ranges);
  const problem = rangesProblem(ranges);
  const set = (i: number, patch: Partial<TimeInterval>) =>
    onChange(ranges.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  return (
    <div className="flex flex-col gap-2">
      {ranges.map((r, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <TimeSelect
            value={r.start}
            label={`${label} range ${i + 1} start`}
            disabled={disabled}
            onChange={(start) => set(i, { start })}
          />
          <span className="text-muted-foreground" aria-hidden>
            –
          </span>
          <TimeSelect
            end
            value={r.end}
            label={`${label} range ${i + 1} end`}
            disabled={disabled}
            onChange={(endValue) => set(i, { end: endValue })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-destructive"
            aria-label={`Remove ${label} range ${i + 1}`}
            disabled={disabled}
            onClick={() => onChange(ranges.filter((_, idx) => idx !== i))}
          >
            <XIcon />
          </Button>
          {i === ranges.length - 1 && next && ranges.length < 8 && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label={`Add another range on ${label}`}
              title="Add another range"
              disabled={disabled}
              onClick={() => onChange([...ranges, next])}
            >
              <PlusIcon />
            </Button>
          )}
        </div>
      ))}
      {problem && (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
