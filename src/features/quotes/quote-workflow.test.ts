import { describe, expect, it } from "vitest";
import { deriveQuoteWorkflow } from "./quote-workflow";

const base = {
  quoteStatus: "accepted",
  workStatus: "not_started",
  plannedInstallationDate: null,
  quoteLines: [
    { id: "line-1", quantity: 5 },
    { id: "line-2", quantity: 3 },
  ],
  deposits: [],
  deliveryNotes: [],
  invoice: null,
};

function state(key: string, workflow = deriveQuoteWorkflow(base)) {
  return workflow.milestones.find((milestone) => milestone.key === key)?.state;
}

describe("deriveQuoteWorkflow", () => {
  it("keeps accepted quote with no later activity pending after quote acceptance", () => {
    const workflow = deriveQuoteWorkflow(base);

    expect(state("quote", workflow)).toBe("complete");
    expect(state("deposit", workflow)).toBe("pending");
    expect(state("work", workflow)).toBe("pending");
    expect(state("delivery", workflow)).toBe("pending");
    expect(state("invoice", workflow)).toBe("pending");
    expect(state("paid", workflow)).toBe("pending");
  });

  it("sums several active deposits and excludes voided deposits", () => {
    const workflow = deriveQuoteWorkflow({
      ...base,
      deposits: [
        { amount: 500, voided_at: null },
        { amount: 700, voided_at: null },
        { amount: 300, voided_at: "2026-06-01T00:00:00Z" },
      ],
    });

    expect(workflow.depositTotal).toBe(1200);
    expect(state("deposit", workflow)).toBe("complete");
  });

  it("marks deposit skipped and work active when work starts without a deposit", () => {
    const workflow = deriveQuoteWorkflow({ ...base, workStatus: "in_production" });

    expect(state("deposit", workflow)).toBe("skipped");
    expect(state("work", workflow)).toBe("active");
  });

  it("allows an invoice before delivery without completing delivery", () => {
    const workflow = deriveQuoteWorkflow({
      ...base,
      invoice: { id: "invoice-1", paid: 0, balance: 1000, cancelled_at: null },
    });

    expect(state("invoice", workflow)).toBe("complete");
    expect(state("delivery", workflow)).toBe("pending");
  });

  it("marks partial confirmed delivery as partial", () => {
    const workflow = deriveQuoteWorkflow({
      ...base,
      deliveryNotes: [
        {
          status: "delivered",
          delivery_note_lines: [{ source_quote_line_id: "line-1", quantity: 2 }],
        },
      ],
    });

    expect(workflow.confirmedDeliveredQuantity).toBe(2);
    expect(state("delivery", workflow)).toBe("partial");
  });

  it("reserves draft delivery quantities without counting them as confirmed delivery", () => {
    const workflow = deriveQuoteWorkflow({
      ...base,
      deliveryNotes: [
        {
          status: "draft",
          delivery_note_lines: [{ source_quote_line_id: "line-1", quantity: 4 }],
        },
      ],
    });

    expect(workflow.reservedQuantity).toBe(4);
    expect(workflow.confirmedDeliveredQuantity).toBe(0);
    expect(state("delivery", workflow)).toBe("pending");
  });

  it("marks full confirmed delivery complete", () => {
    const workflow = deriveQuoteWorkflow({
      ...base,
      deliveryNotes: [
        {
          status: "delivered",
          delivery_note_lines: [
            { source_quote_line_id: "line-1", quantity: 5 },
            { source_quote_line_id: "line-2", quantity: 3 },
          ],
        },
      ],
    });

    expect(state("delivery", workflow)).toBe("complete");
    expect(state("work", workflow)).toBe("complete");
  });

  it("marks a partially paid case as partial, whether or not invoiced", () => {
    const workflow = deriveQuoteWorkflow({
      ...base,
      contract: 1000,
      payments: [{ amount: 400, status: "collected" }],
      invoice: { id: "invoice-1", paid: 400, balance: 600, cancelled_at: null },
    });

    expect(state("paid", workflow)).toBe("partial");
    expect(workflow.paymentStatus).toBe("partial");
    expect(workflow.invoiceBalance).toBe(600);
  });

  it("marks a settled case complete (Soldé) without an invoice and still asks for it", () => {
    const workflow = deriveQuoteWorkflow({
      ...base,
      workStatus: "completed",
      contract: 1000,
      payments: [
        { amount: 500, status: "collected", payment_type: "deposit" },
        { amount: 500, status: "collected", payment_type: "deposit" },
      ],
    });

    expect(state("paid", workflow)).toBe("complete");
    expect(state("invoice", workflow)).toBe("pending");
    expect(workflow.paymentStatus).toBe("paid");
    expect(workflow.recommendedAction).toBe("Creer la facture");
  });

  it("does not count pending cheques as paid", () => {
    const workflow = deriveQuoteWorkflow({
      ...base,
      contract: 1000,
      payments: [
        { amount: 600, status: "collected" },
        { amount: 400, status: "pending" },
      ],
      invoice: { id: "invoice-1", issue_state: "issued", total: 1000, cancelled_at: null },
    });

    expect(workflow.settlement.settled).toBe(false);
    expect(workflow.invoiceBalance).toBe(0);
    expect(state("paid", workflow)).toBe("partial");
  });

  it("marks zero invoice balance as complete", () => {
    const workflow = deriveQuoteWorkflow({
      ...base,
      payments: [{ amount: 1000, status: "collected" }],
      invoice: { id: "invoice-1", total: 1000, paid: 1000, balance: 0, cancelled_at: null },
    });

    expect(state("paid", workflow)).toBe("complete");
  });
});
