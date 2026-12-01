import { createFileRoute } from "@tanstack/react-router";
import { PaymentsPage, type PaymentsFilter } from "@/features/payments/PaymentsPage";
import { pageTitle } from "@/shared/lib/copy";

const FILTERS: readonly PaymentsFilter[] = ["all", "collected", "pending", "rejected", "voided"];

// D13.2: company-wide payments (prototype `#/paiements`); the tab stays in the URL.
export const Route = createFileRoute("/_app/payments")({
  validateSearch: (search: Record<string, unknown>): { f?: PaymentsFilter } => ({
    f: FILTERS.includes(search.f as PaymentsFilter) ? (search.f as PaymentsFilter) : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Paiements") }] }),
  component: PaymentsPage,
});
