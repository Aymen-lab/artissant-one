import type * as React from "react";

// Prototype `.inp` from bplus.css: 38 px on desktop, 44 px with 16 px text up to 860 px.
export const fieldClasses = "inp";

/** Field kinds that need a numeric keypad on phones (UXR-013). */
export type NumericField = "money" | "mm" | "quantity" | "percent" | "phone";

/**
 * Keyboard and autofill attributes for numeric fields. Spread onto an input:
 * `<input {...numericInputProps("money")} />`. Values stay strings; parsing is the caller's job.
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
