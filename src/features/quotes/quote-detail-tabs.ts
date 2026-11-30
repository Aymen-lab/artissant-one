export type QuoteDetailTab = "overview" | "quote" | "work" | "finance";

export function resolveQuoteDetailTab(input: {
  requestedTab?: string | null;
  entryPoint?: string | null;
  quoteStatus: string;
  hasInvoice: boolean;
}): QuoteDetailTab {
  if (
    input.requestedTab === "overview" ||
    input.requestedTab === "quote" ||
    input.requestedTab === "work" ||
    input.requestedTab === "finance"
  ) {
    return input.requestedTab;
  }

  if (input.entryPoint === "work") return "work";
  if (input.quoteStatus === "accepted" && !input.hasInvoice) return "work";
  if (input.quoteStatus === "accepted" && input.hasInvoice) return "overview";
  return "quote";
}
