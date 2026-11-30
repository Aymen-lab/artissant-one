import { describe, expect, it } from "vitest";
import {
  advanceRequestAmount,
  initialPaymentStatus,
  normalizeMethod,
  paymentState,
  summarizeMoney,
} from "./payment-states";

const p = (amount: number, extra: Record<string, unknown> = {}) => ({ amount, ...extra });

describe("payment states (FR-037, FR-038, FR-058)", () => {
  it("cash, transfer and card start collected; cheque and traite start pending", () => {
    expect(initialPaymentStatus("Espèces")).toBe("collected");
    expect(initialPaymentStatus("Virement bancaire")).toBe("collected");
    expect(initialPaymentStatus("Carte bancaire")).toBe("collected");
    expect(initialPaymentStatus("Chèque")).toBe("pending");
    expect(initialPaymentStatus("traite")).toBe("pending");
  });

  it("maps legacy free-text methods conservatively", () => {
    expect(normalizeMethod("Chèque BIAT")).toBe("cheque");
    expect(normalizeMethod("chq")).toBe("cheque");
    expect(normalizeMethod("Virement")).toBe("transfer");
    expect(normalizeMethod("espece")).toBe("cash");
    expect(normalizeMethod("Western Union")).toBe("other");
    expect(normalizeMethod(null)).toBe("other");
  });

  it("derives the state from status, falling back to legacy void markers", () => {
    expect(paymentState(p(10))).toBe("collected");
    expect(paymentState(p(10, { voided_at: "2026-11-01" }))).toBe("voided");
    expect(paymentState(p(10, { status: "pending" }))).toBe("pending");
    expect(paymentState(p(10, { status: "rejected" }))).toBe("rejected");
    expect(paymentState(p(10, { status: "reversed" }))).toBe("reversed");
  });
});

describe("money summary (FR-039, FR-040)", () => {
  it("matches the approved accepted-quote preview (DEV-26-0418)", () => {
    const summary = summarizeMoney({
      contract: 9440,
      payments: [
        p(2000, { status: "collected" }),
        p(2000, { status: "collected" }),
        p(200, { status: "voided" }),
        p(2400, { status: "pending" }),
      ],
      requested: 3776,
    });
    expect(summary).toMatchObject({
      contract: 9440,
      collected: 4000,
      pending: 2400,
      rejected: 0,
      uncovered: 3040,
      overpayment: 0,
      requested: 3776,
      requestedCovered: true,
    });
  });

  it("returns a rejected instrument to uncovered without counting it twice", () => {
    const summary = summarizeMoney({
      contract: 12600,
      payments: [
        p(5000, { status: "collected" }),
        p(2000, { status: "pending" }),
        p(2500, { status: "rejected" }),
      ],
    });
    expect(summary.collected + summary.pending + summary.uncovered).toBe(summary.contract);
    expect(summary.uncovered).toBe(5600);
    expect(summary.rejected).toBe(2500);
  });

  it("only collected money covers a requested advance", () => {
    const summary = summarizeMoney({
      contract: 1000,
      payments: [p(300, { status: "collected" }), p(500, { status: "pending" })],
      requested: 400,
    });
    expect(summary.requestedCovered).toBe(false);
    expect(summary.requestedMissing).toBe(100);
  });

  it("flags an overpayment instead of hiding it (FR-064)", () => {
    const summary = summarizeMoney({
      contract: 800,
      payments: [p(1000, { status: "collected" })],
      refundsCompleted: 50,
    });
    expect(summary.uncovered).toBe(0);
    expect(summary.overpayment).toBe(150);
  });

  it("keeps exact millimes", () => {
    const summary = summarizeMoney({
      contract: 7605.528,
      payments: [
        p(3000.001, { status: "collected" }),
        p(0.1, { status: "pending" }),
        p(0.2, { status: "pending" }),
      ],
    });
    expect(summary.pending).toBe(0.3);
    expect(summary.uncovered).toBe(4605.227);
  });
});

describe("advance request (FR-021, FR-022)", () => {
  it("computes fixed and percentage requests; none by default", () => {
    expect(advanceRequestAmount({ mode: "none", value: 40, totalTtc: 9440 })).toBe(0);
    expect(advanceRequestAmount({ mode: "fixed", value: 2500, totalTtc: 9440 })).toBe(2500);
    expect(advanceRequestAmount({ mode: "percent", value: 40, totalTtc: 9440 })).toBe(3776);
  });
});
