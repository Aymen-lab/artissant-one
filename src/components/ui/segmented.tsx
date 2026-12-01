import * as React from "react";

import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  disabled?: boolean;
};

export type SegmentedProps<T extends string> = {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group (e.g. "Type de client"). */
  label: string;
  className?: string;
  /** Stretch segments to fill the row (mobile forms). */
  block?: boolean;
};

/**
 * Segmented control (prototype `.segc`): billing unit, customer type, payment method.
 * Real buttons with aria-pressed, 44 px on touch widths, raised white chosen segment.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  block,
}: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "segc",
        block && "flex w-full [&>button]:flex-1 [&>button]:justify-center",
        className,
      )}
    >
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className="disabled:cursor-not-allowed disabled:opacity-50"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
