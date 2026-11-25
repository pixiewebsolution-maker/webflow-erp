"use client";

import type { PipelineResponse, TagResponse } from "@wtflo/shared";
import { CheckIcon, PlusIcon, TagIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { StageDot, TagChip } from "@/components/crm/bits";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTagMutations, useTags } from "@/lib/crm-queries";
import { useMembers } from "@/lib/queries";
import { cn } from "@/lib/utils";

const UNASSIGNED = "__none__";

/** Pick a workspace member (or "Unassigned"). */
export function MemberSelect({
  value,
  onChange,
  id,
  disabled,
  allowUnassigned = true,
  placeholder = "Unassigned",
  className,
  size,
}: {
  value: string | null;
  onChange: (userId: string | null) => void;
  id?: string;
  disabled?: boolean;
  allowUnassigned?: boolean;
  placeholder?: string;
  className?: string;
  size?: "sm" | "default";
}) {
  const members = useMembers();
  return (
    <Select
      value={value ?? (allowUnassigned ? UNASSIGNED : undefined)}
      onValueChange={(v) => onChange(v === UNASSIGNED ? null : v)}
      disabled={disabled}
    >
      <SelectTrigger id={id} size={size} className={cn("w-full", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {allowUnassigned && <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>}
        {members.data?.map((m) => (
          <SelectItem key={m.userId} value={m.userId}>
            {m.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Pick a stage. With several pipelines, stages are grouped by pipeline. */
export function StageSelect({
  pipelines,
  value,
  onChange,
  onlyPipelineId,
  id,
  disabled,
  placeholder = "Choose stage",
  className,
  size,
}: {
  pipelines: PipelineResponse[];
  value: string | null;
  onChange: (stageId: string) => void;
  onlyPipelineId?: string;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  size?: "sm" | "default";
}) {
  const shown = onlyPipelineId ? pipelines.filter((p) => p.id === onlyPipelineId) : pipelines;
  const grouped = shown.length > 1;
  return (
    <Select value={value ?? undefined} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} size={size} className={cn("w-full", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {shown.map((p) =>
          grouped ? (
            <SelectGroup key={p.id}>
              <SelectLabel>{p.name}</SelectLabel>
              {p.stages.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  <StageDot color={s.color} />
                  {s.name}
                </SelectItem>
              ))}
            </SelectGroup>
          ) : (
            p.stages.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                <StageDot color={s.color} />
                {s.name}
              </SelectItem>
            ))
          ),
        )}
      </SelectContent>
    </Select>
  );
}

/** Multi-select tags with search, and create a tag by typing a new name. */
export function TagPicker({
  value,
  onChange,
  disabled,
  trigger,
}: {
  value: string[];
  onChange: (tagIds: string[]) => void;
  disabled?: boolean;
  trigger?: React.ReactNode;
}) {
  const tags = useTags();
  const { create } = useTagMutations();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = new Set(value);
  const exact = tags.data?.some((t) => t.name.toLowerCase() === search.trim().toLowerCase());

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  };

  async function createTag() {
    const name = search.trim();
    if (!name) return;
    try {
      const tag = await create.mutateAsync({ name });
      onChange([...value, tag.id]);
      setSearch("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't create tag");
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        {trigger ?? (
          <Button type="button" variant="outline" size="sm" disabled={disabled}>
            <TagIcon />
            Tags
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search or create tag…" value={search} onValueChange={setSearch} />
          <CommandList>
            <CommandEmpty>{search.trim() ? "No matching tags" : "No tags yet"}</CommandEmpty>
            <CommandGroup>
              {tags.data?.map((t) => (
                <CommandItem key={t.id} value={t.name} onSelect={() => toggle(t.id)}>
                  <span className="size-2 rounded-full" style={{ backgroundColor: t.color }} />
                  <span className="flex-1 truncate">{t.name}</span>
                  <CheckIcon className={cn("size-4", selected.has(t.id) ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
            {search.trim() && !exact && (
              <CommandGroup>
                <CommandItem value={`__create__${search}`} onSelect={createTag} disabled={create.isPending}>
                  <PlusIcon />
                  Create &ldquo;{search.trim()}&rdquo;
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Read-only row of tag chips. */
export function TagList({ tags, max }: { tags: TagResponse[]; max?: number }) {
  const shown = max ? tags.slice(0, max) : tags;
  const rest = tags.length - shown.length;
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((t) => (
        <TagChip key={t.id} tag={t} />
      ))}
      {rest > 0 && <span className="text-xs text-muted-foreground">+{rest}</span>}
    </div>
  );
}
