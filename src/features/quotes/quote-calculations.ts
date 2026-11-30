import { lineTotal } from "@/shared/lib/format";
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
  const lineTotals = lines.map((l) =>
    lineTotal(l.width, l.height, l.quantity, l.unit_price, l.unit),
  );
  const subtotal = lineTotals.reduce((a, b) => a + b, 0);
  const base =
    subtotal - Number(discount || 0) + Number(transport || 0) + Number(installation || 0);
  const taxAmount = base * (Number(taxRate || 0) / 100);
  return { lineTotals, subtotal, base, taxAmount, total: base + taxAmount };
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
