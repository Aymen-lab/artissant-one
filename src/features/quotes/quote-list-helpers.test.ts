import { describe, expect, it } from "vitest";
import { matchesQuoteListFilter } from "./quote-list-helpers";

describe("quote list helpers", () => {
  it("keeps accepted quotes visible in Devis", () => {
    expect(matchesQuoteListFilter({ status: "accepted" }, "accepted")).toBe(true);
    expect(matchesQuoteListFilter({ status: "accepted" }, "all")).toBe(true);
  });

  it("counts follow-up quotes as sent", () => {
    expect(matchesQuoteListFilter({ status: "follow_up" }, "sent")).toBe(true);
  });

  it("separates archived quotes from active filters", () => {
    const quote = { status: "draft", archived_at: "2026-06-01T00:00:00Z" };

    expect(matchesQuoteListFilter(quote, "all")).toBe(false);
    expect(matchesQuoteListFilter(quote, "archived")).toBe(true);
  });
});
