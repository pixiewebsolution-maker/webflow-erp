"use client";

import {
  IMPORT_MAX_ROWS,
  IMPORT_TARGETS,
  IMPORT_TARGET_LABELS,
  type ImportTarget,
  type PipelineResponse,
} from "@wtflo/shared";
import { CircleAlertIcon, CircleCheckIcon, FileSpreadsheetIcon, Loader2Icon } from "lucide-react";
import Papa from "papaparse";
import { useId, useState } from "react";
import { toast } from "sonner";
import { StageSelect } from "@/components/crm/pickers";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCustomFields, useImportStatus, useStartImport } from "@/lib/crm-queries";

const SKIP = "__skip__";

/** Guess the target for a CSV column from its header. */
function guessTarget(header: string): string {
  const h = header.toLowerCase().replace(/[^a-z]/g, "");
  if (["name", "fullname", "contactname", "leadname"].includes(h)) return "fullName";
  if (["firstname", "fname", "givenname"].includes(h)) return "firstName";
  if (["lastname", "lname", "surname", "familyname"].includes(h)) return "lastName";
  if (h.includes("email")) return "email";
  if (["phone", "phonenumber", "mobile", "mobilenumber", "whatsapp", "contactnumber", "cell"].includes(h)) return "phone";
  if (["company", "companyname", "business", "organization", "organisation"].includes(h)) return "company";
  if (["value", "dealvalue", "amount", "dealamount"].includes(h)) return "value";
  if (["tags", "tag", "labels"].includes(h)) return "tags";
  return SKIP;
}

type Parsed = { fileName: string; headers: string[]; rows: Record<string, string>[] };

export function ImportDialog({
  open,
  onOpenChange,
  pipelines,
  pipelineId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pipelines: PipelineResponse[];
  pipelineId: string;
}) {
  const fields = useCustomFields();
  const start = useStartImport();
  const fileId = useId();
  const stageFieldId = useId();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [stageId, setStageId] = useState<string | null>(null);
  const [importId, setImportId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const status = useImportStatus(importId);

  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? pipelines[0]!;
  const targetStage = stageId ?? pipeline.stages.find((s) => s.kind === "OPEN")?.id ?? pipeline.stages[0]?.id ?? null;
  const targetPipelineId = pipelines.find((p) => p.stages.some((s) => s.id === targetStage))?.id ?? pipeline.id;

  const targets: { value: string; label: string }[] = [
    ...IMPORT_TARGETS.map((t: ImportTarget) => ({ value: t, label: IMPORT_TARGET_LABELS[t] })),
    ...(fields.data ?? []).map((f) => ({ value: `custom:${f.key}`, label: f.label })),
  ];

  function reset() {
    setParsed(null);
    setMapping({});
    setStageId(null);
    setImportId(null);
    setError(null);
  }

  function close(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.trim(),
      complete: (result) => {
        const headers = (result.meta.fields ?? []).filter(Boolean);
        if (headers.length === 0 || result.data.length === 0) {
          setError("That file has no rows. The first row should be column names.");
          return;
        }
        if (result.data.length > IMPORT_MAX_ROWS) {
          setError(`That file has ${result.data.length.toLocaleString()} rows. Import at most ${IMPORT_MAX_ROWS.toLocaleString()} at a time.`);
          return;
        }
        const guessed: Record<string, string> = {};
        const used = new Set<string>();
        for (const h of headers) {
          let g = guessTarget(h);
          const custom = fields.data?.find((f) => f.label.toLowerCase() === h.toLowerCase());
          if (g === SKIP && custom) g = `custom:${custom.key}`;
          if (g !== SKIP && used.has(g)) g = SKIP;
          if (g !== SKIP) used.add(g);
          guessed[h] = g;
        }
        setMapping(guessed);
        setParsed({ fileName: file.name, headers, rows: result.data });
      },
      error: () => setError("Couldn't read that file. Save it as CSV (UTF-8) and try again."),
    });
  }

  const mapped = Object.values(mapping).filter((t) => t !== SKIP);
  const hasContact = mapped.some((t) => ["fullName", "firstName", "lastName", "email", "phone"].includes(t));

  async function submit() {
    if (!parsed || !targetStage) return;
    const rows = parsed.rows.map((row) => {
      const out: Record<string, string> = {};
      for (const [col, target] of Object.entries(mapping)) {
        if (target !== SKIP && row[col]?.trim()) out[target] = row[col]!.trim().slice(0, 2000);
      }
      return out;
    });
    try {
      const res = await start.mutateAsync({
        fileName: parsed.fileName,
        pipelineId: targetPipelineId,
        stageId: targetStage,
        rows,
      });
      setImportId(res.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    }
  }

  const s = status.data;
  const finished = s?.status === "DONE" || s?.status === "FAILED";

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import leads from CSV</DialogTitle>
          <DialogDescription>
            Leads with an email or phone that already exists are merged, not duplicated. New leads follow the
            pipeline&apos;s assignment rule.
          </DialogDescription>
        </DialogHeader>

        {importId ? (
          <div className="flex flex-col gap-4 py-2">
            {!finished ? (
              <>
                <div className="flex items-center gap-2 text-sm">
                  <Loader2Icon className="size-4 animate-spin" />
                  Importing {s ? `${s.processed.toLocaleString()} of ${s.total.toLocaleString()}` : ""}…
                </div>
                <Progress value={s && s.total ? (s.processed / s.total) * 100 : 5} />
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 font-medium">
                  {s?.status === "DONE" ? (
                    <CircleCheckIcon className="size-5 text-green-600" />
                  ) : (
                    <CircleAlertIcon className="size-5 text-destructive" />
                  )}
                  {s?.status === "DONE" ? "Import finished" : "Import failed"}
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <Stat label="New leads" value={s?.created ?? 0} />
                  <Stat label="Merged into existing" value={s?.merged ?? 0} />
                  <Stat label="Skipped" value={s?.failed ?? 0} />
                </div>
                {s && s.errors.length > 0 && (
                  <div className="flex flex-col gap-1 rounded-md border p-3 text-sm">
                    <span className="font-medium">Rows that weren&apos;t imported</span>
                    <ul className="max-h-40 overflow-y-auto text-muted-foreground">
                      {s.errors.map((e) => (
                        <li key={`${e.row}-${e.message}`}>
                          {e.row > 0 ? `Row ${e.row}: ` : ""}
                          {e.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
            <DialogFooter>
              <Button onClick={() => close(false)} disabled={!finished}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : !parsed ? (
          <div className="flex flex-col gap-4 py-2">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <label
              htmlFor={fileId}
              className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center hover:bg-muted/50"
            >
              <FileSpreadsheetIcon className="size-8 text-muted-foreground" />
              <span className="font-medium">Choose a CSV file</span>
              <span className="text-sm text-muted-foreground">
                First row = column names. Up to {IMPORT_MAX_ROWS.toLocaleString()} rows. Export from Excel or Google
                Sheets as CSV.
              </span>
              <input
                id={fileId}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-sm">
              <strong>{parsed.fileName}</strong>: {parsed.rows.length.toLocaleString()} rows. Match each column to a lead
              field.
            </p>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Column in file</TableHead>
                    <TableHead className="hidden sm:table-cell">Example</TableHead>
                    <TableHead className="w-52">Import as</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsed.headers.map((h) => {
                    const taken = new Set(Object.entries(mapping).filter(([col]) => col !== h).map(([, t]) => t));
                    return (
                      <TableRow key={h}>
                        <TableCell className="font-medium">{h}</TableCell>
                        <TableCell className="hidden max-w-48 truncate text-muted-foreground sm:table-cell">
                          {parsed.rows.find((r) => r[h]?.trim())?.[h] ?? ""}
                        </TableCell>
                        <TableCell>
                          <Select value={mapping[h] ?? SKIP} onValueChange={(v) => setMapping((m) => ({ ...m, [h]: v }))}>
                            <SelectTrigger size="sm" className="w-full" aria-label={`Import "${h}" as`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={SKIP}>
                                <span className="text-muted-foreground">Don&apos;t import</span>
                              </SelectItem>
                              {targets.map((t) => (
                                <SelectItem key={t.value} value={t.value} disabled={taken.has(t.value)}>
                                  {t.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <Field>
              <FieldLabel htmlFor={stageFieldId}>Put new leads in</FieldLabel>
              <StageSelect id={stageFieldId} pipelines={pipelines} value={targetStage} onChange={setStageId} />
            </Field>
            {!hasContact && (
              <Alert variant="destructive">
                <AlertDescription>Match at least one of: name, email or phone.</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={reset}>
                Choose another file
              </Button>
              <Button onClick={submit} disabled={!hasContact || !targetStage || start.isPending}>
                {start.isPending ? "Starting…" : `Import ${parsed.rows.length.toLocaleString()} leads`}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
