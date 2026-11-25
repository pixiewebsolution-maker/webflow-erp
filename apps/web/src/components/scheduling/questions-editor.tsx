"use client";

import type { BookingQuestion } from "@wtflo/shared";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const MAX_QUESTIONS = 10;

/** Editable copy of a question: select options are typed one per line. */
export type QuestionDraft = {
  id: string;
  label: string;
  type: BookingQuestion["type"];
  required: boolean;
  optionsText: string;
};

const TYPE_LABELS: Record<BookingQuestion["type"], string> = {
  text: "Short answer",
  textarea: "Paragraph",
  select: "Dropdown",
};

export function toDraft(q: BookingQuestion): QuestionDraft {
  return { id: q.id, label: q.label, type: q.type, required: q.required, optionsText: (q.options ?? []).join("\n") };
}

export function optionsOf(d: QuestionDraft): string[] {
  return [...new Set(d.optionsText.split("\n").map((o) => o.trim()).filter(Boolean))];
}

export function fromDraft(d: QuestionDraft): BookingQuestion {
  return {
    id: d.id,
    label: d.label.trim(),
    type: d.type,
    required: d.required,
    ...(d.type === "select" ? { options: optionsOf(d) } : {}),
  };
}

/** First problem with the questions, or null. */
export function questionsProblem(list: QuestionDraft[]): string | null {
  for (const [i, q] of list.entries()) {
    if (!q.label.trim()) return `Question ${i + 1} needs a label`;
    if (q.type === "select") {
      const opts = optionsOf(q);
      if (opts.length === 0) return `Question ${i + 1} needs at least one option`;
      if (opts.length > 20) return `Question ${i + 1} can have at most 20 options`;
      if (opts.some((o) => o.length > 80)) return `Options of question ${i + 1} must be 80 characters or fewer`;
    }
  }
  return null;
}

/** Ids like "q_ab12" (must match /^[a-z0-9_]{1,40}$/). Call from event handlers only. */
function newQuestionId(taken: Set<string>): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  for (;;) {
    let id = "q_";
    for (let i = 0; i < 4; i++) id += chars[Math.floor(Math.random() * chars.length)];
    if (!taken.has(id)) return id;
  }
}

export function QuestionsEditor({
  value,
  onChange,
  disabled,
}: {
  value: QuestionDraft[];
  onChange: (list: QuestionDraft[]) => void;
  disabled?: boolean;
}) {
  const baseId = useId();
  const set = (i: number, patch: Partial<QuestionDraft>) =>
    onChange(value.map((q, idx) => (idx === i ? { ...q, ...patch } : q)));
  const move = (i: number, dir: -1 | 1) => {
    const next = [...value];
    const [q] = next.splice(i, 1);
    next.splice(i + dir, 0, q!);
    onChange(next);
  };

  function add() {
    const id = newQuestionId(new Set(value.map((q) => q.id)));
    onChange([...value, { id, label: "", type: "text", required: false, optionsText: "" }]);
  }

  return (
    <div className="flex flex-col gap-3">
      {value.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Name, email, phone and notes are always on the form. Add questions to learn more before the call.
        </p>
      )}
      {value.map((q, i) => {
        const labelId = `${baseId}-${q.id}-label`;
        const requiredId = `${baseId}-${q.id}-required`;
        const optionsId = `${baseId}-${q.id}-options`;
        return (
          <div key={q.id} className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">
                <label htmlFor={labelId} className="sr-only">
                  Question {i + 1}
                </label>
                <Input
                  id={labelId}
                  value={q.label}
                  maxLength={120}
                  placeholder="e.g. What's your monthly ad budget?"
                  disabled={disabled}
                  onChange={(e) => set(i, { label: e.target.value })}
                  className="min-w-0 flex-1"
                />
                <Select
                  value={q.type}
                  disabled={disabled}
                  onValueChange={(type) => set(i, { type: type as QuestionDraft["type"] })}
                >
                  <SelectTrigger className="w-full sm:w-36" aria-label={`Answer type for question ${i + 1}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(TYPE_LABELS) as QuestionDraft["type"][]).map((t) => (
                      <SelectItem key={t} value={t}>
                        {TYPE_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex shrink-0 flex-col gap-0.5 sm:flex-row">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move question ${i + 1} up`}
                  disabled={disabled || i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move question ${i + 1} down`}
                  disabled={disabled || i === value.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={`Remove question ${i + 1}`}
                  disabled={disabled}
                  onClick={() => onChange(value.filter((_, idx) => idx !== i))}
                >
                  <Trash2Icon />
                </Button>
              </div>
            </div>
            {q.type === "select" && (
              <div className="flex flex-col gap-1">
                <label htmlFor={optionsId} className="text-xs text-muted-foreground">
                  Options, one per line
                </label>
                <Textarea
                  id={optionsId}
                  rows={3}
                  value={q.optionsText}
                  placeholder={"Under $1,000\n$1,000 – $5,000\nOver $5,000"}
                  disabled={disabled}
                  onChange={(e) => set(i, { optionsText: e.target.value })}
                />
              </div>
            )}
            <div className="flex items-center gap-2">
              <Checkbox
                id={requiredId}
                checked={q.required}
                disabled={disabled}
                onCheckedChange={(c) => set(i, { required: c === true })}
              />
              <label htmlFor={requiredId} className="text-sm">
                Required
              </label>
            </div>
          </div>
        );
      })}
      {value.length < MAX_QUESTIONS && (
        <Button type="button" variant="outline" size="sm" className="w-fit" disabled={disabled} onClick={add}>
          <PlusIcon />
          Add question
        </Button>
      )}
    </div>
  );
}
