import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { COMMON_COPY } from "@/shared/lib/copy";

type InlineErrorProps = {
  /** What failed, in the user's words (e.g. "Les devis n'ont pas pu être chargés."). */
  title: string;
  description?: string;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
};

/** Inline, recoverable error next to the content that failed (design-system §8 Toasts). */
export function InlineError({
  title,
  description,
  onRetry,
  retrying,
  className,
}: InlineErrorProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-wrap items-start gap-3 rounded-sm border-[1.5px] border-red bg-red-soft px-4 py-3",
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{title}</p>
        <p className="text-sm text-ink">{description ?? COMMON_COPY.loadError}</p>
      </div>
      {onRetry && (
        <Button type="button" variant="outline" onClick={onRetry} disabled={retrying}>
          <RotateCcw aria-hidden="true" />
          {COMMON_COPY.retry}
        </Button>
      )}
    </div>
  );
}
