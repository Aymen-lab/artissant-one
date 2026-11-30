import { describe, expect, it } from "vitest";
import { resolveQuoteDetailTab } from "./quote-detail-tabs";

describe("resolveQuoteDetailTab", () => {
  it("persists explicit URL tab selection", () => {
    expect(
      resolveQuoteDetailTab({
        requestedTab: "finance",
        quoteStatus: "draft",
        hasInvoice: false,
      }),
    ).toBe("finance");
  });

  it("opens Travaux entries on the work tab", () => {
    expect(
      resolveQuoteDetailTab({
        entryPoint: "work",
        quoteStatus: "accepted",
        hasInvoice: false,
      }),
    ).toBe("work");
  });

  it("opens normal draft quotes on the commercial quote tab", () => {
    expect(
      resolveQuoteDetailTab({
        quoteStatus: "draft",
        hasInvoice: false,
      }),
    ).toBe("quote");
  });

  it("summarizes accepted invoiced quotes on overview by default", () => {
    expect(
      resolveQuoteDetailTab({
        quoteStatus: "accepted",
        hasInvoice: true,
      }),
    ).toBe("overview");
  });
});
