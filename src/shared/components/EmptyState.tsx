import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type EmptyStateProps = {
  title?: ReactNode;
  description?: ReactNode;
  /** Exactly one valid next action (design-system §8, UXR-014). */
  action?: ReactNode;
  className?: string;
};

/** Title, one sentence and one next action. No illustration. */
export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "grid justify-items-center gap-1 rounded-sm border border-dashed border-line-strong bg-paper px-5 py-10 text-center",
        className,
      )}
    >
      {title && <p className="font-display text-lg font-semibold leading-6 text-ink">{title}</p>}
      {description && <p className="max-w-prose text-muted-foreground">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
