import { describe, expect, it } from "vitest";
import { customerMoney, listFigures, quoteStep } from "./customer-money";
import { CUSTOMERS_COPY as C } from "./customers.copy";

const inv = (over: Record<string, unknown> = {}) => ({
  id: "f1",
  quote_id: "q1",
  customer_id: "c1",
  status: "partial" as const,
  total: 1000,
  paid: 0,
  balance: 1000,
  due_date: "2000-01-01",
  cancelled_at: null,
  created_at: "2000-01-01",
  issue_state: "issued",
  ...over,
});
const quote = (over: Record<string, unknown> = {}) => ({
  id: "q1",
  customer_id: "c1",
  status: "accepted" as const,
  total: 1000,
  current_contract_amount: null,
  parent_quote_id: null,
  quote_type: "standard",
  work_status: "not_started",
  advance_request_amount: null,
  ...over,
});

describe("customer figures", () => {
  it("counts only collected money as paid", () => {
    const m = customerMoney({
      quotes: [quote()],
      invoices: [inv()],
      payments: [
        { amount: 300, status: "collected", invoice_id: "f1" },
        { amount: 200, status: "pending", invoice_id: "f1" },
        { amount: 100, status: "rejected", invoice_id: "f1" },
      ],
    });
    expect(m).toEqual({ quoted: 1000, invoiced: 1000, collected: 300, rest: 700, late: 700 });
  });

  it("ignores draft invoices, amendments and refused quotes in the quoted and invoiced figures", () => {
    const m = customerMoney({
      quotes: [quote(), quote({ id: "a1", parent_quote_id: "q1" }), quote({ status: "rejected" })],
      invoices: [inv({ issue_state: "draft" })],
      payments: [],
    });
    expect(m.quoted).toBe(1000);
    expect(m.invoiced).toBe(0);
    // The accepted contract is owed whether or not the invoice is issued.
    expect(m.rest).toBe(1000);
    expect(m.late).toBe(0);
  });

  it("owes the accepted contract before any invoice, amendments and advances included", () => {
    const m = customerMoney({
      quotes: [
        quote({
          current_contract_amount: 1200,
          advance_request_amount: 600,
          work_status: "completed",
        }),
      ],
      invoices: [],
      payments: [
        { amount: 400, status: "collected", quote_id: "q1", payment_type: "deposit" },
        { amount: 200, status: "pending", quote_id: "q1", payment_type: "deposit" },
        { amount: 100, status: "reversed", quote_id: "q1", payment_type: "deposit" },
      ],
      today: "2026-12-01",
    });
    expect(m.rest).toBe(800);
    // Realised, no balance deadline: to collect, never late.
    expect(m.late).toBe(0);
  });

  it("aggregates list figures per customer from the quote payments", () => {
    const fig = listFigures(
      [quote(), quote({ parent_quote_id: "q1" })],
      [inv({ paid: 400 })],
      [{ customer_id: "c1", amount: 400, status: "collected", invoice_id: "f1", quote_id: "q1" }],
    );
    expect(fig.get("c1")).toEqual({ quotes: 1, rest: 600, late: 600 });
  });

  it("agrees with the client detail figures", () => {
    const payments = [
      { customer_id: "c1", amount: 300, status: "collected", invoice_id: "f1", quote_id: "q1" },
      { customer_id: "c1", amount: 200, status: "pending", invoice_id: "f1", quote_id: "q1" },
    ];
    const detail = customerMoney({ quotes: [quote()], invoices: [inv()], payments });
    const list = listFigures([quote()], [inv()], payments).get("c1");
    expect(list).toMatchObject({ rest: detail.rest, late: detail.late });
  });

  it("derives the next step label like the prototype", () => {
    const q = quote();
    expect(quoteStep(quote({ status: "draft" }), [], [], [], C.step).label).toBe(C.step.edit);
    expect(quoteStep(q, [q], [], [], C.step)).toEqual({ label: C.step.start, tab: "work" });
    expect(quoteStep(q, [q], [inv()], [], C.step).label).toBe(C.step.collect);
  });

  it("asks for the advance until collected or pending covers it, invoice or not", () => {
    const q = quote({ advance_request_amount: 500 });
    const dep = (amount: number, status: string) => ({
      amount,
      status,
      quote_id: "q1",
      payment_type: "deposit",
    });
    expect(quoteStep(q, [q], [], [dep(200, "collected")], C.step).label).toBe(C.step.advance);
    expect(quoteStep(q, [q], [], [dep(200, "collected"), dep(300, "pending")], C.step).label).toBe(
      C.step.start,
    );
    // A rejected cheque does not cover the advance.
    expect(quoteStep(q, [q], [], [dep(500, "rejected")], C.step).label).toBe(C.step.advance);
    // An issued invoice settled by earlier advances and invoice payments: nothing to collect.
    const paid = [dep(500, "collected"), { amount: 500, status: "collected", invoice_id: "f1" }];
    expect(quoteStep(q, [q], [inv()], paid, C.step).label).toBe(C.step.invoice);
  });
});
