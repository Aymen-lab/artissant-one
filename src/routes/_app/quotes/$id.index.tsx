import { createFileRoute } from "@tanstack/react-router";
import { QuoteDetailPage } from "@/features/quotes/QuoteDetailPage";

export const Route = createFileRoute("/_app/quotes/$id/")({
  head: () => ({ meta: [{ title: "Devis - PVALUX" }] }),
  component: QuoteDetailRoute,
});

function QuoteDetailRoute() {
  const { id } = Route.useParams();
  return <QuoteDetailPage id={id} />;
}
