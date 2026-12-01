import { createFileRoute } from "@tanstack/react-router";
import { InvoiceDetailPage, type InvoiceTab } from "@/features/invoices/InvoiceDetailPage";
import { pageTitle } from "@/shared/lib/copy";

const TABS: readonly InvoiceTab[] = ["overview", "invoice", "payments", "documents"];

// Prototype `#/factures/:id?t=`: the tab stays in the URL; `pay=1` opens the payment drawer.
export const Route = createFileRoute("/_app/invoices/$id")({
  validateSearch: (search: Record<string, unknown>): { tab?: InvoiceTab; pay?: 1 } => ({
    tab: TABS.includes(search.tab as InvoiceTab) ? (search.tab as InvoiceTab) : undefined,
    pay: search.pay === 1 || search.pay === "1" ? 1 : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Facture") }] }),
  component: InvoiceDetailRoute,
});

function InvoiceDetailRoute() {
  const { id } = Route.useParams();
  return <InvoiceDetailPage id={id} />;
}
