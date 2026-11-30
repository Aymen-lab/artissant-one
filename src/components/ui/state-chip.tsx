import * as React from "react";

import { cn } from "@/lib/utils";
import { TONE_CLASSES, type StateToken } from "@/shared/lib/state-tokens";

export type StateChipProps = React.HTMLAttributes<HTMLSpanElement> & {
  state: StateToken;
  /** Optional prefix naming the dimension, e.g. "Paiement" (design-system §8 State chips). */
  kind?: string;
};

/** A state as text plus icon on a full outline; colour only on money tones (FR-048). */
export function StateChip({ state, kind, className, ...props }: StateChipProps) {
  const Icon = state.icon;
  return (
    <span
      className={cn(
        "inline-flex h-[26px] max-w-full items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 text-[13px] font-medium leading-none",
        TONE_CLASSES[state.tone],
        className,
      )}
      {...props}
    >
      <Icon className="size-[15px] shrink-0" aria-hidden="true" />
      {kind && <span className="text-muted-foreground no-underline">{kind}</span>}
      <span className="truncate">{state.label}</span>
    </span>
  );
}
