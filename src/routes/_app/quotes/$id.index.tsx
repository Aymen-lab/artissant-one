import { createFileRoute } from "@tanstack/react-router";
import { QuoteDetailPage } from "@/features/quotes/QuoteDetailPage";
import type { QuoteDetailTab } from "@/features/quotes/quote-detail-tabs";
import { pageTitle } from "@/shared/lib/copy";

export type QuoteDetailSearch = {
  tab?: QuoteDetailTab;
  from?: string;
  /** `?pay=1` opens the advance / payment drawer on load, then is cleared. */
  pay?: 1;
  /** Amendment whose review drawer opens on load (amendment links land on their root quote). */
  amendment?: string;
};

const TABS: readonly QuoteDetailTab[] = ["overview", "quote", "work", "finance"];

export const Route = createFileRoute("/_app/quotes/$id/")({
  validateSearch: (search: Record<string, unknown>): QuoteDetailSearch => ({
    tab: TABS.includes(search.tab as QuoteDetailTab) ? (search.tab as QuoteDetailTab) : undefined,
    from: typeof search.from === "string" && search.from ? search.from : undefined,
    pay: search.pay === 1 || search.pay === "1" ? 1 : undefined,
    amendment:
      typeof search.amendment === "string" && search.amendment ? search.amendment : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Devis") }] }),
  component: QuoteDetailRoute,
});

function QuoteDetailRoute() {
  const { id } = Route.useParams();
  return <QuoteDetailPage id={id} />;
}
