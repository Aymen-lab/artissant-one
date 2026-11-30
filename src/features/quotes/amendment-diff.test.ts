import { describe, expect, it } from "vitest";
import { currentContractAmount, diffAmendment, type ScopeLine } from "./amendment-diff";

const agreed: ScopeLine[] = [
  {
    id: "f1",
    unit: "m2",
    widthMm: 1000,
    heightMm: 1200,
    quantity: 1,
    unitPrice: 500,
    description: "Fenêtre F1",
  },
  {
    id: "f3",
    unit: "m2",
    widthMm: 1000,
    heightMm: 1000,
    quantity: 1,
    unitPrice: 1000,
    description: "Fenêtre F3",
  },
  { id: "p1", unit: "piece", quantity: 1, unitPrice: 2000, description: "Porte" },
];
const totals = { taxRate: 0 };

describe("amendment diff (FR-044)", () => {
  it("classifies added, removed, changed and unchanged lines", () => {
    const proposed: ScopeLine[] = [
      { ...agreed[0], id: "a1", sourceLineId: "f1" },
      { ...agreed[1], id: "a3", sourceLineId: "f3", widthMm: 1200 },
      {
        id: "a4",
        unit: "m2",
        widthMm: 4000,
        heightMm: 2500,
        quantity: 1,
        unitPrice: 114,
        description: "Store banne",
      },
    ];
    const diff = diffAmendment({ agreed, agreedTotals: totals, proposed, proposedTotals: totals });
    expect(diff.added.map((line) => line.description)).toEqual(["Store banne"]);
    expect(diff.removed.map((line) => line.id)).toEqual(["p1"]);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changes).toEqual([{ field: "widthMm", from: 1000, to: 1200 }]);
    expect(diff.unchanged.map((line) => line.id)).toEqual(["f1"]);
  });

  it("derives the net TTC delta and the resulting total", () => {
    const proposed: ScopeLine[] = [
      ...agreed.map((line) => ({ ...line, id: `a-${line.id}`, sourceLineId: line.id })),
      { id: "a4", unit: "piece", quantity: 1, unitPrice: 1140 },
    ];
    const diff = diffAmendment({
      agreed,
      agreedTotals: { taxRate: 19 },
      proposed,
      proposedTotals: { taxRate: 19 },
    });
    expect(diff.previousTotal).toBe(4284); // (600 + 1000 + 2000) × 1.19
    expect(diff.resultingTotal).toBe(5640.6); // + 1140 × 1.19
    expect(diff.deltaTtc).toBe(1356.6);
  });

  it("treats numeric strings and numbers as equal", () => {
    const proposed = agreed.map((line) => ({
      ...line,
      id: `a-${line.id}`,
      sourceLineId: line.id,
      quantity: String(line.quantity),
    }));
    expect(
      diffAmendment({ agreed, agreedTotals: totals, proposed, proposedTotals: totals }).changed,
    ).toEqual([]);
  });
});

describe("current contract (FR-045, FR-046)", () => {
  it("adds accepted deltas in sequence and ignores every other status", () => {
    expect(
      currentContractAmount(9440, [
        { status: "accepted", deltaTtc: 480 },
        { status: "rejected", deltaTtc: 5000 },
        { status: "withdrawn", deltaTtc: 100 },
        { status: "accepted", deltaTtc: -200.5 },
        { status: "offered", deltaTtc: 1340 },
        { status: "draft", deltaTtc: 9 },
      ]),
    ).toBe(9719.5);
  });
});
