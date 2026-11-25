import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";

export function ComingSoon({
  title,
  description,
  phase,
  icon: Icon,
  points,
}: {
  title: string;
  description: string;
  phase: number;
  icon: LucideIcon;
  points: string[];
}) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-10 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <Icon className="size-6 text-muted-foreground" />
        </div>
        <div className="flex flex-col gap-1">
          <p className="font-medium">Coming in Phase {phase}</p>
          <p className="max-w-md text-sm text-muted-foreground">This is what you&apos;ll be able to do here:</p>
        </div>
        <ul className="flex max-w-md flex-col gap-1 text-sm text-muted-foreground">
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
