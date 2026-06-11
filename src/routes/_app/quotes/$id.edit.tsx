import { createFileRoute } from "@tanstack/react-router";
import { EditQuotePage } from "@/features/quotes/EditQuotePage";

export const Route = createFileRoute("/_app/quotes/$id/edit")({
  head: () => ({ meta: [{ title: "Modifier le devis - PVALUX" }] }),
  component: EditQuoteRoute,
});

function EditQuoteRoute() {
  const { id } = Route.useParams();
  return <EditQuotePage quoteId={id} />;
}
