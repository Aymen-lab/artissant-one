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
