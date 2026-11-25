import { CalendarXIcon, RefreshCwIcon, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Outer card used by every public booking screen. */
export function BookingCard({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("w-full overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm", className)}>
      {children}
    </div>
  );
}

/** Placeholder while the booking page loads (also the Suspense fallback). */
export function BookingPageSkeleton({ narrow = false }: { narrow?: boolean }) {
  return (
    <div className="flex min-h-svh w-full justify-center px-4 py-6 sm:items-center sm:py-12">
      <BookingCard className={narrow ? "max-w-xl" : "max-w-5xl lg:grid lg:grid-cols-[18rem_minmax(0,1fr)]"}>
        <div className={cn("flex flex-col gap-4 p-6", !narrow && "border-b lg:border-r lg:border-b-0")} aria-hidden>
          <div className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-lg" />
            <Skeleton className="h-4 w-28" />
          </div>
          <Skeleton className="h-7 w-3/4" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="flex flex-col gap-4 p-6" aria-hidden>
          <Skeleton className="h-6 w-48" />
          <Skeleton className={cn("w-full rounded-xl", narrow ? "h-32" : "aspect-square max-w-sm")} />
        </div>
        <span className="sr-only" role="status">
          Loading…
        </span>
      </BookingCard>
    </div>
  );
}

/** Centered message card: not found, errors, etc. */
export function MessageCard({
  icon: Icon = CalendarXIcon,
  title,
  children,
  onRetry,
}: {
  icon?: LucideIcon;
  title: string;
  children?: React.ReactNode;
  onRetry?: () => void;
}) {
  return (
    <BookingCard className="max-w-md">
      <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-muted">
          <Icon className="size-6 text-muted-foreground" aria-hidden />
        </span>
        <h1 className="text-lg font-semibold text-balance">{title}</h1>
        {children && <div className="text-sm text-balance text-muted-foreground">{children}</div>}
        {onRetry && (
          <Button variant="outline" onClick={onRetry} className="mt-2">
            <RefreshCwIcon />
            Try again
          </Button>
        )}
      </div>
    </BookingCard>
  );
}
