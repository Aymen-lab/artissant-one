import { createFileRoute } from "@tanstack/react-router";
import { InvoiceDetailPage } from "@/features/invoices/InvoiceDetailPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/invoices/$id")({
  head: () => ({ meta: [{ title: pageTitle("Facture") }] }),
  component: InvoiceDetailRoute,
});

function InvoiceDetailRoute() {
  const { id } = Route.useParams();
  return <InvoiceDetailPage id={id} />;
}
