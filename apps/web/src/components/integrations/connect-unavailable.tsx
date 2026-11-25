import { Button } from "@/components/ui/button";

/** Setup notes for the person running the server; never shown to clients on the live site. */
export const SHOW_DEVELOPER_NOTES = process.env.NODE_ENV === "development";

/**
 * What clients see before an integration is switched on for the whole app: the same single
 * Connect button, greyed out, and nothing technical. `developerNotes` appear only in development.
 */
export function ConnectUnavailable({
  label,
  note,
  developerNotes,
}: {
  label: string;
  /** One friendly line, e.g. what to do in the meantime. */
  note?: string;
  developerNotes?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled>{label}</Button>
        <span className="text-sm text-muted-foreground">Coming soon</span>
      </div>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      {SHOW_DEVELOPER_NOTES && developerNotes && (
        <div className="flex w-full flex-col gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          <p className="text-xs font-semibold tracking-wide text-foreground uppercase">Developer note (not shown to clients)</p>
          {developerNotes}
        </div>
      )}
    </div>
  );
}
