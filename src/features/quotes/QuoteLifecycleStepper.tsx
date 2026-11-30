import { cn } from "@/lib/utils";
import { QUOTE_LIFECYCLE_STEPS } from "./quote-status";
import type { WorkflowMilestone, WorkflowMilestoneState } from "./quote-workflow";

const STATE_CLASS: Record<WorkflowMilestoneState, string> = {
  pending: "border-border text-muted-foreground bg-background",
  active: "border-primary bg-primary text-white",
  partial: "border-warning bg-warning text-white",
  complete: "border-success bg-success text-white",
  skipped: "border-muted bg-muted text-muted-foreground",
};

export function QuoteLifecycleStepper({
  currentStep,
  rejected,
  milestones,
}: {
  currentStep?: number;
  rejected: boolean;
  milestones?: WorkflowMilestone[];
}) {
  if (milestones) {
    return (
      <div className="grid gap-2 sm:grid-cols-6">
        {milestones.map((milestone) => (
          <div key={milestone.key} className="rounded-md border bg-background p-3">
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  "size-6 rounded-full border-2 flex items-center justify-center text-xs font-semibold",
                  STATE_CLASS[milestone.state],
                )}
              >
                {iconForState(milestone.state)}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{milestone.label}</div>
                {milestone.description && (
                  <div className="text-[11px] text-muted-foreground truncate">
                    {milestone.description}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  const step = currentStep ?? 0;
  return (
    <div className="flex items-center w-full gap-0">
      {QUOTE_LIFECYCLE_STEPS.map((label, i) => {
        const done = i < step;
        const active = i === step;
        const isRejected = rejected && i === 2;
        return (
          <div key={label} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <div
                className={cn(
                  "size-7 rounded-full border-2 flex items-center justify-center text-xs font-semibold transition-colors",
                  done
                    ? "bg-success border-success text-white"
                    : active && !rejected
                      ? "bg-primary border-primary text-white"
                      : active && rejected
                        ? "bg-destructive border-destructive text-white"
                        : isRejected
                          ? "bg-destructive/20 border-destructive text-destructive"
                          : "bg-background border-border text-muted-foreground",
                )}
              >
                {done ? "OK" : isRejected ? "X" : i + 1}
              </div>
              <span
                className={cn(
                  "text-[10px] font-medium hidden sm:block",
                  done
                    ? "text-success"
                    : active && !rejected
                      ? "text-primary"
                      : active && rejected
                        ? "text-destructive"
                        : "text-muted-foreground",
                )}
              >
                {label}
              </span>
            </div>
            {i < QUOTE_LIFECYCLE_STEPS.length - 1 && (
              <div className={cn("flex-1 h-0.5 mb-4", i < step ? "bg-success" : "bg-border")} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function iconForState(state: WorkflowMilestoneState) {
  if (state === "complete") return "OK";
  if (state === "partial") return "1/2";
  if (state === "skipped") return "-";
  if (state === "active") return ">";
  return "";
}
