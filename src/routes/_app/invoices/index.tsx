import { createFileRoute } from "@tanstack/react-router";
import { InvoicesPage } from "@/features/invoices/InvoicesPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/invoices/")({
  head: () => ({ meta: [{ title: pageTitle("Factures") }] }),
  component: InvoicesPage,
});
