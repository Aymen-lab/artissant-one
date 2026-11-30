import { describe, expect, it } from "vitest";
import { actionGroup, rankActions, type Obligation } from "./action-priority";

const today = "2026-11-30";
const o = (key: string, extra: Partial<Obligation>): Obligation => ({
  key,
  kind: "quote_response",
  amount: 0,
  dueDate: null,
  isBlocker: false,
  ...extra,
});

describe("action groups (FR-067)", () => {
  it("overdue financial obligations are urgent", () => {
    expect(actionGroup(o("i", { kind: "invoice_uncovered", dueDate: "2026-11-18" }), today)).toBe(
      "urgent",
    );
  });
  it("pending refund liabilities and rejected instruments are urgent", () => {
    expect(actionGroup(o("r", { kind: "refund_pending" }), today)).toBe("urgent");
    expect(actionGroup(o("x", { kind: "payment_rejected" }), today)).toBe("urgent");
    expect(actionGroup(o("v", { kind: "overpayment" }), today)).toBe("urgent");
  });
  it("workflow blockers are urgent whatever their date", () => {
    expect(
      actionGroup(
        o("a", { kind: "amendment_resolution", isBlocker: true, dueDate: "2027-01-10" }),
        today,
      ),
    ).toBe("urgent");
  });
  it("items due within seven days are upcoming, including today and day 7", () => {
    expect(actionGroup(o("c0", { kind: "payment_collection", dueDate: "2026-11-30" }), today)).toBe(
      "upcoming",
    );
    expect(actionGroup(o("c7", { kind: "payment_collection", dueDate: "2026-12-07" }), today)).toBe(
      "upcoming",
    );
    expect(actionGroup(o("c8", { kind: "payment_collection", dueDate: "2026-12-08" }), today)).toBe(
      "routine",
    );
  });
  it("an overdue non-financial follow-up is upcoming, not urgent", () => {
    expect(actionGroup(o("q", { kind: "quote_response", dueDate: "2026-11-20" }), today)).toBe(
      "upcoming",
    );
  });
  it("undated actionable work is routine", () => {
    expect(actionGroup(o("f", { kind: "invoicing" }), today)).toBe("routine");
  });
});

describe("ranking (FR-067, FR-068)", () => {
  it("orders blockers, then impact, then earlier due date", () => {
    const ranked = rankActions(
      [
        o("small-early", { kind: "invoice_uncovered", amount: 100, dueDate: "2026-11-01" }),
        o("big-late", { kind: "invoice_uncovered", amount: 4605.528, dueDate: "2026-11-18" }),
        o("blocker", { kind: "amendment_resolution", amount: 1340, isBlocker: true }),
        o("same-amount-later", { kind: "invoice_uncovered", amount: 100, dueDate: "2026-11-10" }),
      ],
      today,
    );
    expect(ranked.urgent.map((item) => item.key)).toEqual([
      "blocker",
      "big-late",
      "small-early",
      "same-amount-later",
    ]);
  });
  it("produces one action per obligation key", () => {
    const ranked = rankActions(
      [
        o("payment:1:collection", {
          kind: "payment_collection",
          amount: 2400,
          dueDate: "2026-12-02",
        }),
        o("payment:1:collection", {
          kind: "payment_collection",
          amount: 2400,
          dueDate: "2026-12-02",
        }),
      ],
      today,
    );
    expect(ranked.upcoming).toHaveLength(1);
  });
});
