import { createFileRoute } from "@tanstack/react-router";
import { QuoteDetailPage } from "@/features/quotes/QuoteDetailPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/quotes/$id/")({
  head: () => ({ meta: [{ title: pageTitle("Devis") }] }),
  component: QuoteDetailRoute,
});

function QuoteDetailRoute() {
  const { id } = Route.useParams();
  return <QuoteDetailPage id={id} />;
}
