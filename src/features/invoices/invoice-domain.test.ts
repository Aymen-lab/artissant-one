import { describe, expect, it } from "vitest";
import {
  calculateInvoiceFinancialSummary,
  canRelanceInvoice,
  getInvoiceDisplayStatus,
  getInvoicePrimaryAction,
} from "./invoice-domain";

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
