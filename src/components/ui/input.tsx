import * as React from "react";

import { cn } from "@/lib/utils";

// design-system §8 Inputs: 44 px, 16 px text (no iOS zoom), line-strong border at rest,
// 1.5 px ink border plus a 2 px teal ring offset by 2 px on focus.
export const fieldClasses =
  "w-full rounded-sm border border-input bg-paper px-3 text-base text-ink transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-[1.5px] focus-visible:border-ink focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_var(--paper),0_0_0_4px_var(--teal)] aria-[invalid=true]:border-red disabled:cursor-not-allowed disabled:bg-ground disabled:opacity-60";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-11 py-2 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
          fieldClasses,
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

/** Field kinds that need a numeric keypad on phones (UXR-013). */
export type NumericField = "money" | "mm" | "quantity" | "percent" | "phone";

/**
 * Keyboard and autofill attributes for numeric fields. Spread onto an `<Input>`:
 * `<Input {...numericInputProps("money")} />`. Values stay strings; parsing is the caller's job.
 */
export function numericInputProps(kind: NumericField): {
  inputMode: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  type: "text" | "tel";
  autoComplete: string;
  enterKeyHint: "next";
  pattern?: string;
} {
  switch (kind) {
    case "mm":
      return {
        inputMode: "numeric",
        type: "text",
        autoComplete: "off",
        enterKeyHint: "next",
        pattern: "[0-9]*",
      };
    case "phone":
      return { inputMode: "tel", type: "tel", autoComplete: "tel", enterKeyHint: "next" };
    case "money":
    case "quantity":
    case "percent":
      return { inputMode: "decimal", type: "text", autoComplete: "off", enterKeyHint: "next" };
  }
}

export { Input };
