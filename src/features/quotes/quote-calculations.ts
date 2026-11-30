import { calcQuoteTotals, metresToMm } from "@/shared/lib/money";
import type { QuoteLineDraft, QuoteTotals } from "./quote.types";

export type QuoteLineFormulaPart = {
  label: string;
  value: number;
  suffix?: string;
};

export const emptyQuoteLine = (): QuoteLineDraft => ({
  product_id: null,
  category: "Cuisine",
  product_type: "fenetres",
  description: "",
  width: 0,
  height: 0,
  quantity: 1,
  unit: "m2",
  unit_price: 0,
});

export function calculateQuoteTotals({
  lines,
  discount,
  transport,
  installation,
  taxRate,
}: {
  lines: QuoteLineDraft[];
  discount: number;
  transport: number;
  installation: number;
  taxRate: number;
}): QuoteTotals {
  // Mirror of the server calculation (contract provisional-1); the RPC result stays authoritative.
  return calcQuoteTotals({
    lines: lines.map((line) => ({
      unit: line.unit,
      widthMm: line.width_mm ?? metresToMm(line.width || 0),
      heightMm: line.height_mm ?? metresToMm(line.height || 0),
      lengthMm: line.length_mm ?? null,
      quantity: line.quantity ?? 1,
      unitPrice: line.unit_price || 0,
    })),
    discount,
    transport,
    installation,
    taxRate: taxRate || 0,
  });
}

export function getQuoteLineFormulaParts(line: QuoteLineDraft): QuoteLineFormulaPart[] {
  if (line.unit === "piece") {
    return [
      { label: "Quantité", value: Number(line.quantity || 0) },
      { label: "Prix unitaire", value: Number(line.unit_price || 0), suffix: "TND" },
    ];
  }

  if (line.unit === "ml") {
    return [
      { label: "Longueur", value: lineMm(line, "length"), suffix: "mm" },
      { label: "Quantité", value: Number(line.quantity || 0) },
      { label: "Prix unitaire", value: Number(line.unit_price || 0), suffix: "TND/ml" },
    ];
  }

  return [
    { label: "Largeur", value: lineMm(line, "width"), suffix: "mm" },
    { label: "Hauteur", value: lineMm(line, "height"), suffix: "mm" },
    { label: "Quantité", value: Number(line.quantity || 0) },
    { label: "Prix unitaire", value: Number(line.unit_price || 0), suffix: "TND/m2" },
  ];
}

/** Millimetres shown and edited for a line; legacy lines only have metres (ml: the width). */
export function lineMm(line: QuoteLineDraft, dim: "width" | "height" | "length"): number {
  if (dim === "length") return Number(line.length_mm ?? metresToMm(line.width || 0) ?? 0);
  if (dim === "width") return Number(line.width_mm ?? metresToMm(line.width || 0) ?? 0);
  return Number(line.height_mm ?? metresToMm(line.height || 0) ?? 0);
}

/**
 * Patch for a millimetre edit. Fills every mm field from the line so a legacy (metre) line is not sent
 * with one mm value and the others null, and keeps the legacy metre columns in step.
 */
export function mmPatch(
  line: QuoteLineDraft,
  dim: "width" | "height" | "length",
  raw: string,
): Partial<QuoteLineDraft> {
  const mm = Number(raw.replace(/\s/g, "").replace(",", "."));
  const value = Number.isFinite(mm) && mm > 0 ? Math.round(mm) : null;
  const metres = value ? value / 1000 : 0;
  const current = (d: "width" | "height" | "length") => lineMm(line, d) || null;
  if (dim === "length") return { length_mm: value, width: metres };
  if (dim === "width") return { width_mm: value, width: metres, height_mm: current("height") };
  return { height_mm: value, height: metres, width_mm: current("width") };
}
