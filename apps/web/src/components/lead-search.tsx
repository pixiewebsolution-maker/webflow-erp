"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { LeadSummary, Paginated } from "@wtflo/shared";
import { SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useWorkspaceId } from "@/components/workspace-context";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Top-bar search: finds leads by name, email or phone and opens the one you pick. Ctrl/⌘+K focuses it. */
export function LeadSearch({ className }: { className?: string }) {
  const ws = useWorkspaceId();
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 200);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useQuery({
    queryKey: ["lead-search", ws, term],
    queryFn: () => api<Paginated<LeadSummary>>(`/leads?q=${encodeURIComponent(term)}&pageSize=6&sort=lastActivityAt`),
    enabled: !!ws && term.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  const items = term.length >= 2 ? (results.data?.items ?? []) : [];
  const showList = open && term.length >= 2;

  function go(lead: LeadSummary) {
    setOpen(false);
    setText("");
    inputRef.current?.blur();
    router.push(`/app/leads/${lead.id}`);
  }

  return (
    <div className={cn("relative w-full max-w-sm", className)}>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Search leads"
        placeholder="Search leads…"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && items[active]) {
            e.preventDefault();
            go(items[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
            inputRef.current?.blur();
          }
        }}
        className="h-9 w-full rounded-lg border border-transparent bg-muted/80 pr-14 pl-9 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-ring/40 focus:bg-background focus:ring-3 focus:ring-ring/15 [&::-webkit-search-cancel-button]:hidden"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border bg-background px-1.5 py-0.5 font-sans text-[10px] text-muted-foreground sm:block">
        Ctrl K
      </kbd>
      {showList && (
        <div
          id={listId}
          role="listbox"
          className="absolute top-full right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-xl border bg-popover p-1 shadow-pop"
        >
          {items.length === 0 ? (
            <p className="px-3 py-4 text-center text-sm text-muted-foreground">
              {results.isFetching ? "Searching…" : "No leads found"}
            </p>
          ) : (
            items.map((l, i) => (
              <button
                key={l.id}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(l)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left",
                  i === active && "bg-muted",
                )}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                  {l.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{l.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{l.email ?? l.phone ?? l.company ?? ""}</span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
