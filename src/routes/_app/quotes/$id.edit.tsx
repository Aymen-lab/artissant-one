import { createFileRoute } from "@tanstack/react-router";
import { EditQuotePage } from "@/features/quotes/EditQuotePage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/quotes/$id/edit")({
  head: () => ({ meta: [{ title: pageTitle("Modifier le devis") }] }),
  component: EditQuoteRoute,
});

function EditQuoteRoute() {
  const { id } = Route.useParams();
  return <EditQuotePage quoteId={id} />;
}
