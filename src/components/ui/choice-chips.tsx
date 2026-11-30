import { cn } from "@/lib/utils";

export type ChoiceOption<T extends string> = { value: T; label: string };

/**
 * Single-choice chips that wrap on narrow screens (payment method, communication method).
 * Real buttons with aria-pressed, 44 px tall on touch widths.
 */
export function ChoiceChips<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: readonly ChoiceOption<T>[];
  onChange: (value: T) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-11 rounded-sm border px-3.5 text-[15px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:h-9 md:text-sm",
              pressed
                ? "border-ink bg-ink text-paper"
                : "border-line-strong bg-paper text-ink hover:bg-hover",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
