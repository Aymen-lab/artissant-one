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
      widthMm: metresToMm(line.width || 0),
      heightMm: metresToMm(line.height || 0),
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
      { label: "Longueur", value: Number(line.width || 0), suffix: "m" },
      { label: "Quantité", value: Number(line.quantity || 0) },
      { label: "Prix unitaire", value: Number(line.unit_price || 0), suffix: "TND/ml" },
    ];
  }

  return [
    { label: "Largeur", value: Number(line.width || 0), suffix: "m" },
    { label: "Hauteur", value: Number(line.height || 0), suffix: "m" },
    { label: "Quantité", value: Number(line.quantity || 0) },
    { label: "Prix unitaire", value: Number(line.unit_price || 0), suffix: "TND/m2" },
  ];
}
