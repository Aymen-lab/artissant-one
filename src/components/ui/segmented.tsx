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
 * Segmented control (design-system §8): billing unit, customer type, payment method.
 * Real buttons with aria-pressed, 44 px on touch widths, ink fill on the chosen segment.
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
        "inline-grid auto-cols-fr grid-flow-col overflow-hidden rounded-sm border border-line-strong bg-paper",
        block && "grid w-full",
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
            className={cn(
              "grid h-11 place-items-center px-3.5 text-[15px] font-medium text-ink transition-colors focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 md:h-10 [&+&]:border-s [&+&]:border-line",
              pressed ? "bg-ink text-paper" : "hover:bg-hover",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
