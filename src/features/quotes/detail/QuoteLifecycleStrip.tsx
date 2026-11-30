import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { QuoteLifecycleStage, QuoteLifecycleStageState } from "../quote-lifecycle";

// Lifecycle milestones: neutral ink for the current step, teal only for completed (done),
// red only for a rejection (a fault). Every state also carries its label.
const STATE_CLASS: Record<QuoteLifecycleStageState, string> = {
  completed: "border-teal bg-teal text-paper",
  current: "border-ink bg-ink text-paper",
  pending: "border-line-strong bg-paper text-muted-foreground",
  rejected: "border-red bg-red text-paper",
  inactive: "border-dashed border-line-strong bg-ground text-muted-foreground",
};

const STATE_LABEL: Record<QuoteLifecycleStageState, string> = {
  completed: "terminé",
  current: "en cours",
  pending: "à venir",
  rejected: "refusé",
  inactive: "non applicable",
};

export function QuoteLifecycleStrip({ stages }: { stages: QuoteLifecycleStage[] }) {
  return (
    <div className="screen-only overflow-x-auto rounded-sm border border-line bg-paper px-2 py-3">
      <ol className="relative grid min-w-[760px] grid-cols-8">
        <span
          aria-hidden="true"
          className="absolute inset-x-[6.25%] top-[13px] h-px bg-line-strong"
        />
        {stages.map((stage) => (
          <li key={stage.key} className="relative z-10 text-center">
            <span
              aria-hidden="true"
              className={cn(
                "mx-auto grid size-7 place-items-center rounded-full border-[1.5px]",
                STATE_CLASS[stage.state],
              )}
            >
              {stage.state === "completed" && <Check className="size-4" />}
              {stage.state === "rejected" && <X className="size-4" />}
              {stage.state === "current" && <span className="size-2 rounded-full bg-paper" />}
            </span>
            <span className="mt-1.5 block truncate px-1 text-xs font-medium text-ink">
              {stage.label}
            </span>
            <span className="sr-only">, {STATE_LABEL[stage.state]}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
