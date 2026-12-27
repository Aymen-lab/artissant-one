import { describe, expect, it } from "vitest";
import { fiscalStatus, quoteObligation, quoteSettlement } from "./quote-settlement";

const today = "2026-12-01";
const pay = (amount: number, status: string, extra: Record<string, unknown> = {}) => ({
  amount,
  status,
  ...extra,
});

describe("quoteSettlement", () => {
  it("tracks a missing advance before any invoice (collected vs pending)", () => {
    const s = quoteSettlement({
      contract: 2000,
      advanceRequested: 1000,
      payments: [pay(300, "collected"), pay(200, "pending")],
    });
    expect(s).toMatchObject({
      collected: 300,
      pending: 200,
      uncovered: 1500,
      advanceCollected: 300,
      advancePending: 200,
      advanceMissing: 500,
      settled: false,
      fiscal: "none",
      invoiceId: null,
      invoiceRequired: true,
    });
  });

  it("counts every payment of the root, advances and invoice payments, once each", () => {
    const deposit = pay(500, "collected", { id: "p1", payment_type: "deposit" });
    const onInvoice = pay(1500, "collected", { id: "p2", invoice_id: "f1" });
    const s = quoteSettlement({
      contract: 2000,
      payments: [deposit, onInvoice, onInvoice],
      invoice: { id: "f1", issue_state: "issued", total: 2000 },
    });
    expect(s.collected).toBe(2000);
    expect(s.settled).toBe(true);
    expect(s.fiscal).toBe("issued");
    expect(s.invoiceRequired).toBe(false);
  });

  it("follows an accepted amendment through the contract amount", () => {
    const s = quoteSettlement({ contract: 2600, payments: [pay(2000, "collected")] });
    expect(s.uncovered).toBe(600);
    expect(s.settled).toBe(false);
  });

  it("keeps rejected, voided and reversed instruments out of the money", () => {
    const s = quoteSettlement({
      contract: 1000,
      payments: [
        pay(400, "rejected"),
        pay(300, "voided"),
        pay(200, "reversed"),
        pay(100, null as never, { voided_at: "2026-11-01" }),
        pay(250, "collected"),
      ],
    });
    expect(s.collected).toBe(250);
    expect(s.rejected).toBe(400);
    expect(s.uncovered).toBe(750);
  });

  it("is not settled while a cheque is pending", () => {
    const s = quoteSettlement({
      contract: 1000,
      payments: [pay(600, "collected"), pay(400, "pending")],
    });
    expect(s.uncovered).toBe(0);
    expect(s.settled).toBe(false);
  });

  it("separates the fiscal status from payment", () => {
    expect(fiscalStatus(null)).toBe("none");
    expect(fiscalStatus({ id: "f", issue_state: "draft" })).toBe("draft");
    expect(fiscalStatus({ id: "f", issue_state: "issued", cancelled_at: "2026-01-01" })).toBe(
      "none",
    );
    const settledDraft = quoteSettlement({
      contract: 500,
      payments: [pay(500, "collected")],
      invoice: { id: "f", issue_state: "draft" },
    });
    expect(settledDraft).toMatchObject({ settled: true, fiscal: "draft", invoiceRequired: true });
  });
});

describe("quoteObligation", () => {
  const s = (over: Parameters<typeof quoteSettlement>[0]) => quoteSettlement(over);

  it("asks for the missing advance only, overdue only after its deadline", () => {
    const base = s({ contract: 2000, advanceRequested: 1000, payments: [pay(400, "pending")] });
    expect(quoteObligation(base, { today, workStatus: "not_started" })).toEqual({
      kind: "advance",
      due: 600,
      pending: 400,
      overdue: false,
      deadline: null,
    });
    expect(
      quoteObligation(base, { today, workStatus: "not_started", advanceDueDate: "2026-11-20" })
        ?.overdue,
    ).toBe(true);
    expect(
      quoteObligation(base, { today, workStatus: "not_started", advanceDueDate: "2026-12-10" })
        ?.overdue,
    ).toBe(false);
  });

  it("has nothing to ask during the work once the advance is covered", () => {
    const covered = s({
      contract: 2000,
      advanceRequested: 1000,
      payments: [pay(1000, "collected")],
    });
    expect(quoteObligation(covered, { today, workStatus: "in_production" })).toBeNull();
  });

  it("asks for the balance after fulfilment, by the balance or the invoice due date", () => {
    const rest = s({ contract: 2000, payments: [pay(1000, "collected")] });
    expect(quoteObligation(rest, { today, workStatus: "completed" })).toMatchObject({
      kind: "balance",
      due: 1000,
      overdue: false,
    });
    expect(
      quoteObligation(rest, { today, fulfilled: true, balanceDueDate: "2026-11-30" })?.overdue,
    ).toBe(true);
    const issued = s({
      contract: 2000,
      payments: [pay(1000, "collected")],
      invoice: { id: "f1", issue_state: "issued", total: 2000 },
    });
    // The invoice due date replaces the quote balance date once issued.
    expect(
      quoteObligation(issued, {
        today,
        workStatus: "completed",
        balanceDueDate: "2026-11-01",
        invoiceDueDate: "2026-12-15",
      }),
    ).toMatchObject({ kind: "balance", overdue: false, deadline: "2026-12-15" });
  });

  it("flags a broken payment promise while money is uncovered", () => {
    const rest = s({ contract: 2000, payments: [pay(500, "collected")] });
    expect(
      quoteObligation(rest, { today, workStatus: "in_production", promisedDate: "2026-11-28" }),
    ).toMatchObject({ kind: "promise", overdue: true, due: 1500 });
    const paid = s({ contract: 2000, payments: [pay(2000, "collected")] });
    expect(quoteObligation(paid, { today, promisedDate: "2026-11-28" })).toBeNull();
  });

  it("a broken promise asks for what was due: the missing advance before realisation (I5)", () => {
    const ctx = { today, workStatus: "in_production", promisedDate: "2026-11-28" };
    // Nothing paid: only the 595 advance, not the 1 190 contract.
    const none = s({ contract: 1190, advanceRequested: 595, payments: [] });
    expect(quoteObligation(none, ctx)).toMatchObject({ kind: "promise", due: 595, pending: 0 });
    // A pending cheque covering part of the advance is not asked twice.
    const part = s({ contract: 1190, advanceRequested: 595, payments: [pay(200, "pending")] });
    expect(quoteObligation(part, ctx)).toMatchObject({ kind: "promise", due: 395, pending: 200 });
    // Advance covered: the promise concerns the balance and keeps it.
    const adv = s({ contract: 1190, advanceRequested: 595, payments: [pay(595, "collected")] });
    expect(quoteObligation(adv, ctx)).toMatchObject({ kind: "promise", due: 595 });
    // Realised: the whole uncovered balance is due.
    expect(quoteObligation(none, { ...ctx, workStatus: "completed" })).toMatchObject({
      kind: "promise",
      due: 1190,
    });
  });

  it("excludes pending instruments from the amount to obtain", () => {
    const rest = s({
      contract: 2000,
      payments: [pay(1000, "collected"), pay(1000, "pending")],
    });
    expect(quoteObligation(rest, { today, workStatus: "completed" })).toBeNull();
  });
});

describe("refunds and cancellation (I2)", () => {
  it("a pending refund reserves part of the trop-perçu without changing cash", () => {
    const s = quoteSettlement({
      contract: 595,
      payments: [pay(1190, "collected")],
      refunds: [{ amount: 200, status: "pending" }],
    });
    expect(s).toMatchObject({
      collected: 1190,
      overpayment: 595,
      refundPending: 200,
      refundable: 395,
    });
  });

  it("a completed refund leaves the cash; cancelled refunds count for nothing", () => {
    const s = quoteSettlement({
      contract: 595,
      payments: [pay(1190, "collected")],
      refunds: [
        { amount: 595, status: "completed" },
        { amount: 50, status: "cancelled" },
      ],
    });
    expect(s).toMatchObject({
      collected: 595,
      overpayment: 0,
      refunded: 595,
      refundable: 0,
      settled: true,
    });
  });

  it("a cancelled job owes only its retained amount: no advance, no obligation, no invoice", () => {
    const s = quoteSettlement({
      contract: 1190,
      advanceRequested: 595,
      payments: [pay(300, "collected")],
      retained: 100,
    });
    expect(s).toMatchObject({
      cancelled: true,
      contract: 100,
      uncovered: 0,
      overpayment: 200,
      refundable: 200,
      advanceMissing: 0,
      invoiceRequired: false,
    });
    expect(quoteObligation(s, { today })).toBeNull();
  });

  it("a cancelled job with nothing retained and everything refunded owes nothing", () => {
    const s = quoteSettlement({
      contract: 1190,
      payments: [pay(300, "collected")],
      refunds: [{ amount: 300, status: "completed" }],
      retained: 0,
    });
    expect(s).toMatchObject({ collected: 0, refundable: 0, uncovered: 0 });
  });
});
