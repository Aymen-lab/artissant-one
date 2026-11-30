import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { COMMON_COPY } from "@/shared/lib/copy";

/** Row placeholders while a list loads: never zeros or "aucun" before data arrives (UXR-014). */
export function ListSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={COMMON_COPY.loading}
      className={cn("divide-y divide-line rounded-sm border border-line bg-paper", className)}
    >
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-4 py-3.5">
          <Skeleton className="size-7 shrink-0" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="h-5 w-24" />
        </div>
      ))}
    </div>
  );
}
