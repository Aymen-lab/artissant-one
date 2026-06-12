import { describe, expect, it } from "vitest";
import { calculatePaymentCeiling, wouldOverpayInvoice } from "./payment-calculations";

describe("payment calculations", () => {
  it("calculates the maximum editable payment amount without double-counting the current payment", () => {
    expect(
      calculatePaymentCeiling({
        invoiceTotal: 100,
        invoicePaid: 80,
        editingPaymentAmount: 30,
      }),
    ).toBe(50);
  });

  it("never returns a negative payment ceiling", () => {
    expect(calculatePaymentCeiling({ invoiceTotal: 100, invoicePaid: 150 })).toBe(0);
  });

  it("detects overpayment against active non-voided payments", () => {
    expect(
      wouldOverpayInvoice({
        invoiceTotal: 100,
        activePaidExcludingCurrent: 70,
        amount: 31,
      }),
    ).toBe(true);
    expect(
      wouldOverpayInvoice({
        invoiceTotal: 100,
        activePaidExcludingCurrent: 70,
        amount: 30,
      }),
    ).toBe(false);
  });
});
