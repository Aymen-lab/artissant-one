import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  calcAdvanceRequest,
  calcLineMeasure,
  calcLineTotal,
  calcQuoteTotals,
  CONTRACT_VERSION,
  metresToMm,
  roundTnd,
} from "./money";

// T014: the same golden cases are asserted in SQL by supabase/tests/20_calculation.test.sql (T015).
type GoldenLine = {
  name: string;
  unit: string;
  width_mm: number | null;
  height_mm: number | null;
  length_mm: number | null;
  quantity: string;
  unit_price: string;
  expected_measure: string;
  expected_total: string;
};
type GoldenQuote = {
  name: string;
  lines: Omit<GoldenLine, "name" | "expected_measure" | "expected_total">[];
  discount: string;
  transport: string;
  installation: string;
  tax_rate: string;
  expected: { subtotal: string; tax_base: string; tax_amount: string; total: string };
};
type Golden = {
  contract_version: string;
  lines: GoldenLine[];
  quotes: GoldenQuote[];
  advances: { name: string; total: string; percent: string; expected: string }[];
  fodec: (Omit<GoldenQuote, "lines" | "expected"> & {
    lines: (GoldenQuote["lines"][number] & { fodec_applicable: boolean })[];
    fodec_rate: string;
    expected: GoldenQuote["expected"] & { fodec_base: string; fodec_amount: string };
  })[];
};

const golden: Golden = JSON.parse(
  readFileSync(
    resolve(__dirname, "../../../supabase/tests/fixtures/golden-calculations.json"),
    "utf8",
  ),
);

const toLine = (line: GoldenQuote["lines"][number]) => ({
  unit: line.unit,
  widthMm: line.width_mm,
  heightMm: line.height_mm,
  lengthMm: line.length_mm,
  quantity: line.quantity,
  unitPrice: line.unit_price,
});

describe(`money (${CONTRACT_VERSION})`, () => {
  it("uses the fixture's contract version", () => {
    expect(golden.contract_version).toBe(CONTRACT_VERSION);
  });

  for (const line of golden.lines) {
    it(`line: ${line.name}`, () => {
      expect(calcLineMeasure(toLine(line))).toBe(Number(line.expected_measure));
      expect(calcLineTotal(toLine(line))).toBe(Number(line.expected_total));
    });
  }

  for (const quote of golden.quotes) {
    it(`quote: ${quote.name}`, () => {
      const totals = calcQuoteTotals({
        lines: quote.lines.map(toLine),
        discount: quote.discount,
        transport: quote.transport,
        installation: quote.installation,
        taxRate: quote.tax_rate,
      });
      expect(totals.subtotal).toBe(Number(quote.expected.subtotal));
      expect(totals.base).toBe(Number(quote.expected.tax_base));
      expect(totals.taxAmount).toBe(Number(quote.expected.tax_amount));
      expect(totals.total).toBe(Number(quote.expected.total));
    });
  }

  for (const quote of golden.fodec) {
    it(`fodec: ${quote.name}`, () => {
      const totals = calcQuoteTotals({
        lines: quote.lines.map((l) => ({ ...toLine(l), fodec: l.fodec_applicable })),
        discount: quote.discount,
        transport: quote.transport,
        installation: quote.installation,
        taxRate: quote.tax_rate,
        fodecRate: quote.fodec_rate,
      });
      expect(totals.subtotal).toBe(Number(quote.expected.subtotal));
      expect(totals.base).toBe(Number(quote.expected.tax_base));
      expect(totals.fodecBase).toBe(Number(quote.expected.fodec_base));
      expect(totals.fodecAmount).toBe(Number(quote.expected.fodec_amount));
      expect(totals.taxAmount).toBe(Number(quote.expected.tax_amount));
      expect(totals.total).toBe(Number(quote.expected.total));
    });
  }

  for (const advance of golden.advances) {
    it(`advance: ${advance.name}`, () => {
      expect(calcAdvanceRequest(advance.total, advance.percent)).toBe(Number(advance.expected));
    });
  }

  it("rounds half away from zero, including negatives", () => {
    expect(roundTnd("0.0005")).toBe(0.001);
    expect(roundTnd("-0.0005")).toBe(-0.001);
    expect(roundTnd("2.0004999")).toBe(2);
  });

  it("is exact where float arithmetic is not", () => {
    // 0.1 + 0.2 style drift: 1.005 * 1 must round to 1.005, 1.0005 to 1.001.
    expect(calcLineTotal({ unit: "piece", quantity: 1, unitPrice: "1.0005" })).toBe(1.001);
    expect(
      calcLineTotal({ unit: "m2", widthMm: 1200, heightMm: 1400, quantity: 3, unitPrice: 0.1 }),
    ).toBe(0.504);
  });

  it("converts the current metre fields to millimetres exactly", () => {
    expect(metresToMm(1.2)).toBe("1200");
    expect(metresToMm("0.0015")).toBe("1.5");
    expect(metresToMm(null)).toBeNull();
  });
});
