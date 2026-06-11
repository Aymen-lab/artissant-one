import { cn } from "@/lib/utils";
import { QUOTE_LIFECYCLE_STEPS } from "./quote-status";

export function QuoteLifecycleStepper({
  currentStep,
  rejected,
}: {
  currentStep: number;
  rejected: boolean;
}) {
  return (
    <div className="flex items-center w-full gap-0">
      {QUOTE_LIFECYCLE_STEPS.map((label, i) => {
        const done = i < currentStep;
        const active = i === currentStep;
        const isRejected = rejected && i === 2;
        return (
          <div key={label} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <div
                className={cn(
                  "size-7 rounded-full border-2 flex items-center justify-center text-xs font-bold transition-colors",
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
                {done ? "✓" : isRejected ? "✗" : i + 1}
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
              <div
                className={cn("flex-1 h-0.5 mb-4", i < currentStep ? "bg-success" : "bg-border")}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
