"use client";

import type { LeadSummary } from "@wtflo/shared";
import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { initialsOf } from "@/components/crm/bits";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLeads } from "@/lib/crm-queries";
import { cn } from "@/lib/utils";

/** The bits of a lead a picker hands back. */
export type PickedLead = { id: string; name: string; email: string | null; phone: string | null };

/**
 * Searchable lead (client) dropdown. Searches on the server, so it works with any number of leads.
 * `clearable` adds an × to unlink the lead.
 */
export function LeadPicker({
  id,
  value,
  onChange,
  placeholder = "Choose a lead…",
  clearable = false,
  className,
}: {
  id?: string;
  value: PickedLead | null;
  onChange: (lead: PickedLead | null) => void;
  placeholder?: string;
  clearable?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const leads = useLeads({ q: q.trim() || undefined, pageSize: 8, sort: "createdAt", order: "desc" });
  const items: LeadSummary[] = leads.data?.items ?? [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={cn("relative", className)}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className={cn("w-full justify-between font-normal", clearable && value && "pr-14")}
          >
            {value ? (
              <span className="flex min-w-0 items-center gap-2">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[9px] font-semibold text-primary">
                  {initialsOf(value.name)}
                </span>
                <span className="truncate">{value.name}</span>
              </span>
            ) : (
              <span className="truncate text-muted-foreground">{placeholder}</span>
            )}
            <ChevronsUpDownIcon className="text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        {clearable && value && (
          <button
            type="button"
            aria-label="Remove lead"
            onClick={() => onChange(null)}
            className="absolute top-1/2 right-8 flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-3.5" />
          </button>
        )}
      </div>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search name, email or phone…" value={q} onValueChange={setQ} />
          <CommandList>
            <CommandEmpty>{leads.isPending ? "Searching…" : "No leads found."}</CommandEmpty>
            <CommandGroup>
              {items.map((l) => (
                <CommandItem
                  key={l.id}
                  value={l.id}
                  onSelect={() => {
                    onChange({ id: l.id, name: l.name, email: l.email ?? null, phone: l.phone ?? null });
                    setOpen(false);
                  }}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[10px] font-semibold text-primary">
                    {initialsOf(l.name)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{l.name}</span>
                    {(l.company || l.email || l.phone) && (
                      <span className="truncate text-xs text-muted-foreground">{l.company ?? l.email ?? l.phone}</span>
                    )}
                  </span>
                  {value?.id === l.id && <CheckIcon className="text-primary" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
