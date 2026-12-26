import { describe, expect, it } from "vitest";
import { getQuoteCapabilities } from "./quote-capabilities";

describe("getQuoteCapabilities", () => {
  it("locks accepted commercial editing and allows operational work", () => {
    const caps = getQuoteCapabilities({
      quoteStatus: "accepted",
      workStatus: "not_started",
      hasInvoice: false,
    });

    expect(caps.canEditQuote).toBe(false);
    expect(caps.canCreateAmendment).toBe(true);
    expect(caps.canStartWork).toBe(true);
    expect(caps.canRecordDeposit).toBe(true);
  });

  it("does not expose archive for accepted quotes when backend rejects it", () => {
    const caps = getQuoteCapabilities({
      quoteStatus: "accepted",
      workStatus: "in_production",
      hasInvoice: false,
    });

    expect(caps.canArchiveQuote).toBe(false);
  });

  it("keeps completed unpaid work financially actionable", () => {
    const caps = getQuoteCapabilities({
      quoteStatus: "accepted",
      workStatus: "completed",
      hasInvoice: true,
      invoiceStatus: "partial",
      invoiceBalance: 500,
    });

    expect(caps.canCompleteWork).toBe(false);
    expect(caps.canChangeWorkStatus).toBe(false);
    expect(caps.canRecordPayment).toBe(true);
  });

  it("records payments on an accepted quote invoice or not, deposits until the invoice is issued", () => {
    const before = getQuoteCapabilities({
      quoteStatus: "accepted",
      workStatus: "completed",
      hasInvoice: false,
      fiscal: "none",
      settled: false,
    });
    expect(before.canRecordPayment).toBe(true);
    expect(before.canRecordDeposit).toBe(true);

    const draft = getQuoteCapabilities({
      quoteStatus: "accepted",
      hasInvoice: true,
      fiscal: "draft",
      settled: false,
    });
    expect(draft.canRecordDeposit).toBe(true);

    const issued = getQuoteCapabilities({
      quoteStatus: "accepted",
      hasInvoice: true,
      fiscal: "issued",
      settled: false,
    });
    expect(issued.canRecordDeposit).toBe(false);
    expect(issued.canRecordPayment).toBe(true);

    const settled = getQuoteCapabilities({
      quoteStatus: "accepted",
      hasInvoice: false,
      fiscal: "none",
      settled: true,
    });
    expect(settled.canRecordPayment).toBe(false);
    expect(settled.canCreateInvoice).toBe(true);
  });

  it("allows sent quotes to be accepted or rejected", () => {
    const caps = getQuoteCapabilities({
      quoteStatus: "sent",
      hasInvoice: false,
      hasPhone: true,
    });

    expect(caps.canAcceptQuote).toBe(true);
    expect(caps.canRejectQuote).toBe(true);
  });

  it("only allows sending a valid ready draft", () => {
    expect(
      getQuoteCapabilities({
        quoteStatus: "draft",
        hasInvoice: false,
        readyToSend: true,
      }).canSendQuote,
    ).toBe(true);

    expect(
      getQuoteCapabilities({
        quoteStatus: "draft",
        hasInvoice: false,
        readyToSend: false,
      }).canSendQuote,
    ).toBe(false);
  });

  it("blocks invalid commercial transitions through capabilities", () => {
    const draft = getQuoteCapabilities({
      quoteStatus: "draft",
      hasInvoice: false,
      readyToSend: true,
    });
    const accepted = getQuoteCapabilities({
      quoteStatus: "accepted",
      hasInvoice: false,
      workStatus: "not_started",
    });
    const rejected = getQuoteCapabilities({
      quoteStatus: "rejected",
      hasInvoice: false,
    });

    expect(draft.canAcceptQuote).toBe(false);
    expect(draft.canRejectQuote).toBe(false);
    expect(accepted.canRejectQuote).toBe(false);
    expect(rejected.canStartWork).toBe(false);
  });
});
