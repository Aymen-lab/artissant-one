import { createFileRoute } from "@tanstack/react-router";
import { InvoicesPage, type InvoicesFilter } from "@/features/invoices/InvoicesPage";
import { pageTitle } from "@/shared/lib/copy";

const FILTERS: readonly InvoicesFilter[] = [
  "all",
  "draft",
  "sent",
  "partial",
  "paid",
  "late",
  "cancelled",
];

// Prototype `#/factures?f=`: the tab stays in the URL.
export const Route = createFileRoute("/_app/invoices/")({
  validateSearch: (search: Record<string, unknown>): { f?: InvoicesFilter } => ({
    f: FILTERS.includes(search.f as InvoicesFilter) ? (search.f as InvoicesFilter) : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Factures") }] }),
  component: InvoicesPage,
});
