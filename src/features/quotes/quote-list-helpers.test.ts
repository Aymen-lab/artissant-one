import { describe, expect, it } from "vitest";
import { getPrimaryQuoteListAction, matchesQuoteListFilter } from "./quote-list-helpers";

describe("quote list helpers", () => {
  it("keeps accepted quotes visible in Devis and routes their work action to the work tab", () => {
    const quote = { status: "accepted", work_status: "in_production" };

    expect(matchesQuoteListFilter(quote, "accepted")).toBe(true);
    expect(getPrimaryQuoteListAction(quote)).toEqual({
      label: "Suivre le travail",
      tab: "work",
    });
  });

  it("opens normal draft quote action on the quote tab", () => {
    expect(getPrimaryQuoteListAction({ status: "draft" })).toEqual({
      label: "Continuer",
      tab: "quote",
    });
  });

  it("uses finance as primary action when an invoice exists", () => {
    expect(
      getPrimaryQuoteListAction({
        status: "accepted",
        invoices: [{ id: "invoice-1", status: "partial", cancelled_at: null }],
      }),
    ).toEqual({ label: "Voir la facture", tab: "finance" });
  });

  it("separates archived quotes from active filters", () => {
    const quote = { status: "draft", archived_at: "2026-06-01T00:00:00Z" };

    expect(matchesQuoteListFilter(quote, "all")).toBe(false);
    expect(matchesQuoteListFilter(quote, "archived")).toBe(true);
  });
});
