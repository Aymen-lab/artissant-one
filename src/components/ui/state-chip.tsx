import * as React from "react";

import { cn } from "@/lib/utils";
import type { StateTone, StateToken } from "@/shared/lib/state-tokens";

export type StateChipProps = React.HTMLAttributes<HTMLSpanElement> & {
  state: StateToken;
  /** Optional prefix naming the dimension, e.g. "Paiement". */
  kind?: string;
};

/** Prototype `.st` tone classes (bplus.css). */
const ST: Record<StateTone, string> = {
  neutral: "neutral",
  info: "info",
  collected: "ok",
  pending: "pending",
  fault: "fault",
  blocked: "ghost",
  void: "neutral",
};

/** A state as a tinted text label (prototype `.st`); the label always carries the meaning. */
export function StateChip({ state, kind, className, ...props }: StateChipProps) {
  return (
    <span className={cn("st", ST[state.tone], className)} {...props}>
      {kind && <span style={{ opacity: 0.75 }}>{kind}</span>}
      <span>{state.label}</span>
    </span>
  );
}
