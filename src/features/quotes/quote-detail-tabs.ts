export type QuoteDetailTab = "overview" | "quote" | "work" | "finance";

const TABS: readonly QuoteDetailTab[] = ["overview", "quote", "work", "finance"];

/** Tab from the URL; the prototype opens on "Aperçu", Travaux entries open "Suivi". */
export function resolveQuoteDetailTab(input: {
  requestedTab?: string | null;
  entryPoint?: string | null;
}): QuoteDetailTab {
  if (TABS.includes(input.requestedTab as QuoteDetailTab))
    return input.requestedTab as QuoteDetailTab;
  if (input.entryPoint === "work") return "work";
  return "overview";
}
