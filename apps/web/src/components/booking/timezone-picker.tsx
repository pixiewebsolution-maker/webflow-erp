"use client";

import { ChevronsUpDownIcon, GlobeIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { allTimezones, formatTime, tzName, tzOffset } from "./booking-utils";

/** Searchable timezone selector with a small caption. Shows each zone's offset and local time. */
export function TimezonePicker({
  label,
  value,
  onChange,
  now,
}: {
  /** Caption above the button, e.g. "Time zone". */
  label: string;
  value: string;
  onChange: (tz: string) => void;
  /** Current time, for "3:04 pm" labels. */
  now: number;
}) {
  const [open, setOpen] = useState(false);
  const time = formatTime(new Date(now).toISOString(), value);

  return (
    <div className="flex flex-col gap-1.5">
      {/* Visual caption; the button carries the full accessible name. */}
      <span className="text-xs font-medium text-muted-foreground" aria-hidden>
        {label}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            aria-label={`${label}: ${tzName(value)}, ${time} now. Change time zone`}
            className="-mx-2 h-auto min-h-9 w-[calc(100%+1rem)] justify-start gap-2 px-2 py-1.5 text-left font-normal whitespace-normal"
          >
            <GlobeIcon className="text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">
              {tzName(value)}
              <span className="text-muted-foreground"> · {time}</span>
            </span>
            <ChevronsUpDownIcon className="text-muted-foreground" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) max-w-[calc(100vw-2rem)] min-w-72 p-0" align="start">
          {/* Only build the long list while the popover is open. */}
          {open && (
            <TimezoneList
              value={value}
              now={now}
              onSelect={(tz) => {
                onChange(tz);
                setOpen(false);
              }}
            />
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

function TimezoneList({ value, now, onSelect }: { value: string; now: number; onSelect: (tz: string) => void }) {
  const zones = useMemo(() => {
    const list = allTimezones();
    const withCurrent = list.includes(value) ? list : [value, ...list];
    const iso = new Date(now).toISOString();
    return withCurrent.map((tz) => ({ tz, offset: tzOffset(tz, now), time: formatTime(iso, tz) }));
  }, [value, now]);

  return (
    <Command>
      <CommandInput placeholder="Search city or offset…" aria-label="Search time zones" />
      <CommandList>
        <CommandEmpty>No matching time zone</CommandEmpty>
        <CommandGroup>
          {zones.map((z) => (
            <CommandItem
              key={z.tz}
              value={z.tz}
              keywords={[tzName(z.tz), z.offset]}
              data-checked={z.tz === value}
              onSelect={() => onSelect(z.tz)}
            >
              <span className="min-w-0 flex-1 truncate">{tzName(z.tz)}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {z.offset} · {z.time}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
