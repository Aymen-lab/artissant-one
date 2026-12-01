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
            className="chip"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
