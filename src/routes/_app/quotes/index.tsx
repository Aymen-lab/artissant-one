import { createFileRoute } from "@tanstack/react-router";
import { QuotesPage } from "@/features/quotes/QuotesPage";
import type { QuoteListFilter } from "@/features/quotes/quote-list-helpers";
import { pageTitle } from "@/shared/lib/copy";

const FILTERS: readonly QuoteListFilter[] = [
  "all",
  "draft",
  "sent",
  "accepted",
  "rejected",
  "archived",
];

export type QuotesSearch = { filter?: QuoteListFilter; q?: string };

// Filters and the search text live in the URL so returning from a quote keeps the list context
// (FR-079); /work redirects here with filter=accepted.
export const Route = createFileRoute("/_app/quotes/")({
  validateSearch: (search: Record<string, unknown>): QuotesSearch => ({
    filter: FILTERS.includes(search.filter as QuoteListFilter)
      ? (search.filter as QuoteListFilter)
      : undefined,
    q: typeof search.q === "string" && search.q ? search.q : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Devis") }] }),
  component: QuotesPage,
});
