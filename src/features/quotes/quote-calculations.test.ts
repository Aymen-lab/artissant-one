import { describe, expect, it } from "vitest";
import { calculateQuoteTotals, getQuoteLineFormulaParts } from "./quote-calculations";
import type { QuoteLineDraft } from "./quote.types";

const baseLine: QuoteLineDraft = {
  category: "Cuisine",
  product_type: "fenetres",
  description: "Test",
  width: 2,
  height: 3,
  quantity: 2,
  unit: "m2",
  unit_price: 100,
};

describe("quote calculations", () => {
  it("calculates line totals, taxable base, tax, and total", () => {
    const totals = calculateQuoteTotals({
      lines: [baseLine, { ...baseLine, unit: "piece", quantity: 3, unit_price: 50 }],
      discount: 50,
      transport: 20,
      installation: 30,
      taxRate: 19,
    });

    expect(totals.lineTotals).toEqual([1200, 150]);
    expect(totals.subtotal).toBe(1350);
    expect(totals.base).toBe(1350);
    expect(totals.taxAmount).toBe(256.5);
    expect(totals.total).toBe(1606.5);
  });

  it("uses the correct formula parts for each supported unit", () => {
    expect(
      getQuoteLineFormulaParts({ ...baseLine, unit: "piece" }).map((part) => part.label),
    ).toEqual(["Quantité", "Prix unitaire"]);
    expect(getQuoteLineFormulaParts({ ...baseLine, unit: "ml" }).map((part) => part.label)).toEqual(
      ["Longueur", "Quantité", "Prix unitaire"],
    );
    expect(getQuoteLineFormulaParts(baseLine).map((part) => part.label)).toEqual([
      "Largeur",
      "Hauteur",
      "Quantité",
      "Prix unitaire",
    ]);
  });
});
