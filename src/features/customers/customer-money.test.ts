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

  it("ignores draft invoices, amendments and refused quotes", () => {
    const m = customerMoney({
      quotes: [quote(), quote({ id: "a1", parent_quote_id: "q1" }), quote({ status: "rejected" })],
      invoices: [inv({ issue_state: "draft" })],
      payments: [],
    });
    expect(m.quoted).toBe(1000);
    expect(m.invoiced).toBe(0);
    expect(m.rest).toBe(0);
  });

  it("aggregates list figures per customer", () => {
    const fig = listFigures([quote(), quote({ parent_quote_id: "q1" })], [inv({ paid: 400 })]);
    expect(fig.get("c1")).toEqual({ quotes: 1, rest: 600, late: 600 });
  });

  it("derives the next step label like the prototype", () => {
    const q = quote();
    expect(quoteStep(quote({ status: "draft" }), [], [], [], C.step).label).toBe(C.step.edit);
    expect(quoteStep(q, [q], [], [], C.step)).toEqual({ label: C.step.start, tab: "work" });
    expect(quoteStep(q, [q], [inv()], [], C.step).label).toBe(C.step.collect);
  });
});
