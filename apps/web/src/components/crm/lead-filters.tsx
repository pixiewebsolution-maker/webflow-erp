"use client";

import { LEAD_SOURCES, LEAD_SOURCE_LABELS, type LeadSource } from "@wtflo/shared";
import { SearchIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTags } from "@/lib/crm-queries";
import { useMembers } from "@/lib/queries";

export type LeadFilterValues = {
  q?: string;
  ownerId?: string;
  source?: LeadSource;
  tagId?: string;
};

const ALL = "__all__";

/** Search box (debounced) + owner, source and tag filters. */
export function LeadFilters({
  value,
  onChange,
  children,
}: {
  value: LeadFilterValues;
  onChange: (v: LeadFilterValues) => void;
  children?: React.ReactNode;
}) {
  const members = useMembers();
  const tags = useTags();
  const [search, setSearch] = useState(value.q ?? "");

  // Debounce typing: only update the filters 300ms after the last keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((value.q ?? "") !== search.trim()) onChange({ ...value, q: search.trim() || undefined });
    }, 300);
    return () => clearTimeout(t);
  }, [search, value, onChange]);

  const active = !!(value.q || value.ownerId || value.source || value.tagId);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-64">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Search name, email, phone…"
          aria-label="Search leads"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-8"
        />
      </div>
      <Select value={value.ownerId ?? ALL} onValueChange={(v) => onChange({ ...value, ownerId: v === ALL ? undefined : v })}>
        <SelectTrigger className="w-[9.5rem]" aria-label="Owner">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All owners</SelectItem>
          <SelectItem value="me">My leads</SelectItem>
          <SelectItem value="none">Unassigned</SelectItem>
          {members.data?.map((m) => (
            <SelectItem key={m.userId} value={m.userId}>
              {m.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={value.source ?? ALL}
        onValueChange={(v) => onChange({ ...value, source: v === ALL ? undefined : (v as LeadSource) })}
      >
        <SelectTrigger className="w-[9rem]" aria-label="Source">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All sources</SelectItem>
          {LEAD_SOURCES.map((s) => (
            <SelectItem key={s} value={s}>
              {LEAD_SOURCE_LABELS[s]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {(tags.data?.length ?? 0) > 0 && (
        <Select value={value.tagId ?? ALL} onValueChange={(v) => onChange({ ...value, tagId: v === ALL ? undefined : v })}>
          <SelectTrigger className="w-[8.5rem]" aria-label="Tag">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All tags</SelectItem>
            {tags.data?.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                <span className="size-2 rounded-full" style={{ backgroundColor: t.color }} />
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {active && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setSearch("");
            onChange({});
          }}
        >
          <XIcon />
          Clear
        </Button>
      )}
      {children}
    </div>
  );
}
