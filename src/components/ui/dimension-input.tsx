import * as React from "react";

import { cn } from "@/lib/utils";
import { fieldClasses, numericInputProps } from "./input";
import { Cote } from "./cote";
import { Label } from "./label";

export type DimensionInputProps = {
  /** Stable prefix for the two input ids. */
  id: string;
  width: string;
  height: string;
  onWidthChange: (value: string) => void;
  onHeightChange: (value: string) => void;
  widthLabel?: string;
  heightLabel?: string;
  /** Billing in pieces: dimensions are recorded but not billed (design-system §8). */
  pieceMode?: boolean;
  /** Area read-out override (e.g. from the calculation module); computed in m² otherwise. */
  area?: string;
  disabled?: boolean;
  className?: string;
};

function toMm(value: string) {
  const n = Number(value.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const AREA = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const MM = new Intl.NumberFormat("fr-TN", { maximumFractionDigits: 0 });

/** One mm field with its unit suffix and numeric keypad. */
function MmField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div
        className={cn(
          "flex h-11 min-w-0 items-center gap-2 pe-3 focus-within:border-[1.5px] focus-within:border-ink focus-within:shadow-[0_0_0_2px_var(--paper),0_0_0_4px_var(--teal)]",
          fieldClasses,
          "px-0",
        )}
      >
        <input
          id={id}
          {...numericInputProps("mm")}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="money h-full w-full min-w-0 flex-1 bg-transparent ps-3 text-[17px] outline-none"
        />
        <span aria-hidden="true" className="text-sm font-medium text-muted-foreground">
          mm
        </span>
      </div>
    </div>
  );
}

/** Width × height pair in millimetres with live cotes and an area read-out (FR-017, D06.2). */
export function DimensionInput({
  id,
  width,
  height,
  onWidthChange,
  onHeightChange,
  widthLabel = "Largeur",
  heightLabel = "Hauteur",
  pieceMode,
  area,
  disabled,
  className,
}: DimensionInputProps) {
  const w = toMm(width);
  const h = toMm(height);
  const computed = w && h ? `${AREA.format((w * h) / 1_000_000)} m²` : null;
  const readout = area ?? computed;
  return (
    <div className={cn("grid gap-2", className)}>
      {w && <Cote aria-label={`${widthLabel} ${MM.format(w)} mm`}>{MM.format(w)} mm</Cote>}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)] items-end gap-x-2.5 gap-y-2 md:grid-cols-[minmax(0,1fr)_24px_minmax(0,1fr)_auto]">
        <MmField
          id={`${id}-width`}
          label={widthLabel}
          value={width}
          onChange={onWidthChange}
          disabled={disabled}
        />
        <span aria-hidden="true" className="pb-3 text-center text-muted-foreground">
          ×
        </span>
        <MmField
          id={`${id}-height`}
          label={heightLabel}
          value={height}
          onChange={onHeightChange}
          disabled={disabled}
        />
        <output
          htmlFor={`${id}-width ${id}-height`}
          aria-live="polite"
          className="col-span-full whitespace-nowrap font-display text-[15px] font-semibold leading-5 tabular-nums md:col-span-1 md:pb-3"
        >
          {readout ? `= ${readout}` : null}
          {pieceMode && (
            <span className="ms-2 font-sans text-[13px] font-medium text-muted-foreground">
              non facturé
            </span>
          )}
        </output>
      </div>
    </div>
  );
}
