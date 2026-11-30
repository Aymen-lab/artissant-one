import { cn } from "@/lib/utils";
import type { QuoteLifecycleStage, QuoteLifecycleStageState } from "../quote-lifecycle";

const STATE_CLASS: Record<QuoteLifecycleStageState, string> = {
  completed: "bg-success text-success-foreground ring-success/20",
  current: "bg-accent text-accent-foreground ring-accent/25",
  pending: "bg-muted text-muted-foreground ring-border",
  rejected: "bg-destructive text-destructive-foreground ring-destructive/20",
  inactive: "bg-muted/40 text-muted-foreground/50 ring-border/50",
};

export function QuoteLifecycleStrip({ stages }: { stages: QuoteLifecycleStage[] }) {
  return (
    <div className="screen-only overflow-x-auto py-2">
      <div className="relative grid min-w-[760px] grid-cols-8">
        <div className="absolute start-[6.25%] end-[6.25%] top-[18px] h-0.5 bg-border" />
        {stages.map((stage) => (
          <div key={stage.key} className="relative z-10 text-center">
            <div
              className={cn(
                "mx-auto grid size-9 place-items-center rounded-full text-xs font-semibold ring-4 ring-background",
                STATE_CLASS[stage.state],
              )}
            >
              {iconForState(stage.state)}
            </div>
            <div className="mt-2 truncate px-1 text-[11px] font-semibold text-foreground">
              {stage.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function iconForState(state: QuoteLifecycleStageState) {
  if (state === "completed") return "✓";
  if (state === "current") return "•";
  if (state === "rejected") return "×";
  return "";
}
