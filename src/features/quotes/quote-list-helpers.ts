import { normalizeWorkStatus } from "./quote-workflow";

export type QuoteListFilter = "all" | "draft" | "sent" | "accepted" | "rejected" | "archived";

export type QuoteListLike = {
  status?: string | null;
  archived_at?: string | null;
  work_status?: string | null;
  invoices?: { id: string; status?: string | null; cancelled_at?: string | null }[] | null;
};

export function matchesQuoteListFilter(quote: QuoteListLike, filter: QuoteListFilter) {
  const archived = Boolean(quote.archived_at);
  if (filter === "archived") return archived;
  if (archived) return false;
  if (filter === "all") return true;
  if (filter === "sent") return quote.status === "sent" || quote.status === "follow_up";
  return quote.status === filter;
}

export function getPrimaryQuoteListAction(quote: QuoteListLike) {
  const activeInvoice = quote.invoices?.find((invoice) => !invoice.cancelled_at);
  if (activeInvoice) return { label: "Voir la facture", tab: "finance" as const };
  if (quote.status === "draft") return { label: "Continuer", tab: "quote" as const };
  if (quote.status === "accepted") {
    const workStatus = normalizeWorkStatus(quote.work_status);
    return {
      label: workStatus === "completed" ? "Voir le suivi" : "Suivre le travail",
      tab: "work" as const,
    };
  }
  if (quote.status === "rejected") return { label: "Dupliquer", tab: "quote" as const };
  return { label: "Voir", tab: "quote" as const };
}
