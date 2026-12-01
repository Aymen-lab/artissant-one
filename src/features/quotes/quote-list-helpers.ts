export type QuoteListFilter = "all" | "draft" | "sent" | "accepted" | "rejected" | "archived";

export type QuoteListLike = {
  status?: string | null;
  archived_at?: string | null;
};

export function matchesQuoteListFilter(quote: QuoteListLike, filter: QuoteListFilter) {
  const archived = Boolean(quote.archived_at);
  if (filter === "archived") return archived;
  if (archived) return false;
  if (filter === "all") return true;
  if (filter === "sent") return quote.status === "sent" || quote.status === "follow_up";
  return quote.status === filter;
}
