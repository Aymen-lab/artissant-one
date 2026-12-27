import { calcQuoteTotals, metresToMm } from "@/shared/lib/money";
import { QUOTE_EDITOR_COPY } from "./quote-editor.copy";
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
  fodecRate = 0,
}: {
  lines: QuoteLineDraft[];
  discount: number;
  transport: number;
  installation: number;
  taxRate: number;
  fodecRate?: number;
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
      fodec: line.fodec_applicable,
    })),
    discount,
    transport,
    installation,
    taxRate: taxRate || 0,
    fodecRate,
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

export const needW = (l: QuoteLineDraft) => l.unit === "m2" || l.unit === "ml";
export const needH = (l: QuoteLineDraft) => l.unit === "m2";
/** Width shown in the first mm field: the length for `ml` lines. */
export const widthMm = (l: QuoteLineDraft) =>
  l.unit === "ml" ? lineMm(l, "length") : lineMm(l, "width");

/** First missing required value of a line (prototype save check), or null. */
export function lineError(l: QuoteLineDraft): string | null {
  if (needW(l) && !widthMm(l)) return QUOTE_EDITOR_COPY.lines.errWidth;
  if (needH(l) && !lineMm(l, "height")) return QUOTE_EDITOR_COPY.lines.errHeight;
  if (!(Number(l.quantity) > 0)) return QUOTE_EDITOR_COPY.lines.errQuantity;
  if (!l.unit_price) return QUOTE_EDITOR_COPY.lines.errPrice;
  if (!l.description.trim()) return QUOTE_EDITOR_COPY.lines.errDescription;
  return null;
}
