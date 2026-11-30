import * as React from "react";

import { cn } from "@/lib/utils";

export type CoteProps = React.HTMLAttributes<HTMLDivElement> & {
  /** The measured value, always real (design-system §7). */
  children: React.ReactNode;
  /** Label at the start instead of centred (short scope notes under a KPI). */
  align?: "center" | "start";
  orientation?: "horizontal" | "vertical";
};

/**
 * The cote: a dimension line with 1.5 px end ticks and a label on a paper knockout.
 * Sanctioned uses only: quote-line dimensions, KPI scope, settlement total, amendment delta.
 * The line is decorative; the label carries the meaning. It mirrors as a whole in RTL.
 */
export function Cote({
  children,
  align = "center",
  orientation = "horizontal",
  className,
  ...props
}: CoteProps) {
  const vertical = orientation === "vertical";
  const tick = vertical
    ? "w-[9px] bg-[linear-gradient(var(--muted-foreground),var(--muted-foreground))] bg-[length:1px_100%] bg-center bg-no-repeat"
    : "h-[9px] bg-[linear-gradient(var(--muted-foreground),var(--muted-foreground))] bg-[length:100%_1px] bg-center bg-no-repeat";
  return (
    <div
      className={cn(
        "flex items-center gap-1.5 text-xs font-medium leading-4 text-muted-foreground",
        vertical && "flex-col [writing-mode:vertical-rl] rotate-180",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex-1",
          tick,
          vertical
            ? "border-t-[1.5px] border-muted-foreground"
            : "border-s-[1.5px] border-muted-foreground",
          align === "start" && "max-w-2 flex-none basis-2",
        )}
      />
      <span className="whitespace-nowrap tabular-nums">{children}</span>
      <span
        aria-hidden="true"
        className={cn(
          "flex-1",
          tick,
          vertical
            ? "border-b-[1.5px] border-muted-foreground"
            : "border-e-[1.5px] border-muted-foreground",
        )}
      />
    </div>
  );
}
