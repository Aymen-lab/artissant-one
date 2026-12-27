import { describe, expect, it } from "vitest";
import {
  calculateInvoiceFinancialSummary,
  defaultInvoiceDue,
  canRelanceInvoice,
  getInvoiceDisplayStatus,
  getInvoicePrimaryAction,
  invoiceMoney,
  invoiceStatus,
} from "./invoice-domain";

describe("invoiceMoney with a trop-perçu", () => {
  it("caps the amount applied at the total and keeps the excess separate", () => {
    const m = invoiceMoney({
      total: 595,
      deposits: [
        { amount: 1000, status: "collected", payment_type: "deposit" },
        { amount: 190, status: "pending", payment_type: "deposit" },
      ],
    });
    expect(m).toMatchObject({
      paid: 595,
      collected: 1000,
      overpayment: 405,
      rest: 0,
      uncovered: 0,
    });
  });
});

describe("invoiceMoney / invoiceStatus (prototype invMoney / invStatus)", () => {
  const m = invoiceMoney({
    total: 1000,
    deposits: [
      { amount: 200, status: "collected", payment_type: "deposit" },
      { amount: 100, status: "pending", payment_type: "deposit" },
      { amount: 50, status: "rejected", payment_type: "deposit" },
    ],
    payments: [
      { amount: 300, status: "collected", payment_type: "invoice_payment" },
      { amount: 150, status: "pending", payment_type: "invoice_payment" },
      { amount: 999, status: "reversed", payment_type: "invoice_payment" },
      // A deposit also linked to the invoice is counted once, from the quote.
      { amount: 200, status: "collected", payment_type: "deposit" },
    ],
  });

  it("counts only collected money as paid; pending covers without being paid", () => {
    expect(m).toEqual({
      total: 1000,
      paid: 500,
      collected: 500,
      overpayment: 0,
      pending: 250,
      advances: 200,
      rest: 500,
      uncovered: 250,
    });
  });

  it("derives the prototype labels in order", () => {
    const issued = { issue_state: "issued", cancelled_at: null, due_date: "2026-12-10" };
    expect(invoiceStatus({ ...issued, issue_state: "draft" }, m, "2026-12-01")).toBe("draft");
    expect(invoiceStatus({ ...issued, cancelled_at: "x" }, m, "2026-12-01")).toBe("cancelled");
    expect(invoiceStatus(issued, m, "2026-12-01")).toBe("partially_paid");
    expect(invoiceStatus(issued, m, "2026-12-11")).toBe("overdue");
    expect(invoiceStatus(issued, { ...m, rest: 0 }, "2026-12-11")).toBe("paid");
    expect(invoiceStatus(issued, { ...m, paid: 0 }, "2026-12-01")).toBe("sent");
  });
});

const baseInvoice = {
  id: "inv-1",
  company_id: "co-1",
  customer_id: "cus-1",
  invoice_number: "FAC-2026-0031",
  status: "unpaid" as const,
  total: 1000,
  paid: 250,
  balance: 750,
  due_date: "2026-06-01",
  cancelled_at: null,
  cancellation_reason: null,
  cancelled_by: null,
  quote_id: null,
  created_at: "2026-05-01T00:00:00Z",
  updated_at: "2026-05-01T00:00:00Z",
  customers: null,
};

describe("invoice-domain", () => {
  it("excludes voided payments and deposits from the financial summary", () => {
    const summary = calculateInvoiceFinancialSummary({
      invoice: { ...baseInvoice, paid: 0, balance: 1000 },
      payments: [
        { amount: 300, voided_at: null },
        { amount: 900, voided_at: "2026-06-02T00:00:00Z" },
      ],
      deposits: [{ amount: 200, voided_at: null, payment_type: "deposit" }],
      today: new Date("2026-06-29T12:00:00Z"),
    });

    expect(summary.paymentTotal).toBe(300);
    expect(summary.appliedDepositTotal).toBe(200);
    expect(summary.paidTotal).toBe(500);
    expect(summary.remainingBalance).toBe(500);
  });

  it("derives overdue before partial/sent display status", () => {
    const summary = calculateInvoiceFinancialSummary({
      invoice: baseInvoice,
      today: new Date("2026-06-29T12:00:00Z"),
    });

    expect(summary.isOverdue).toBe(true);
    expect(getInvoiceDisplayStatus(baseInvoice, summary)).toBe("overdue");
    expect(getInvoicePrimaryAction("overdue")).toEqual({
      action: "relance",
      label: "Relancer sur WhatsApp",
    });
  });

  it("does not allow relance for paid, cancelled, or missing-phone invoices", () => {
    const overdue = calculateInvoiceFinancialSummary({
      invoice: baseInvoice,
      today: new Date("2026-06-29T12:00:00Z"),
    });
    expect(
      canRelanceInvoice({
        invoice: baseInvoice,
        financialSummary: overdue,
        customer: { whatsapp: "+21611111111" },
      }),
    ).toBe(true);
    expect(
      canRelanceInvoice({
        invoice: baseInvoice,
        financialSummary: overdue,
        customer: {},
      }),
    ).toBe(false);
    expect(
      canRelanceInvoice({
        invoice: { ...baseInvoice, cancelled_at: "2026-06-20T00:00:00Z" },
        financialSummary: overdue,
        customer: { phone: "+21611111111" },
      }),
    ).toBe(false);
  });
});

describe("defaultInvoiceDue (I5)", () => {
  const today = "2026-12-27";
  it("uses the agreed balance deadline while it is ahead", () => {
    expect(
      defaultInvoiceDue({ today, balanceDueDate: "2027-01-10", paymentTerms: "à 30 jours" }),
    ).toBe("2027-01-10");
  });
  it("reads days from the payment terms, else payment at delivery, else 30 days", () => {
    expect(defaultInvoiceDue({ today, paymentTerms: "Paiement à 15 jours fin de mois" })).toBe(
      "2027-01-11",
    );
    expect(
      defaultInvoiceDue({
        today,
        paymentTerms: "Acompte de 50 % à la commande. Solde à la livraison.",
      }),
    ).toBe(today);
    expect(defaultInvoiceDue({ today, balanceDueDate: "2026-12-01", paymentTerms: null })).toBe(
      "2027-01-26",
    );
  });
});
