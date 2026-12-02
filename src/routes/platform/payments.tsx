import { createFileRoute } from "@tanstack/react-router";
import { PlatformPaymentsPage, type PaymentFilter } from "@/features/platform/PlatformPaymentsPage";
import { pageTitle } from "@/shared/lib/copy";

const FILTERS: readonly PaymentFilter[] = ["pending", "confirmed", "all"];

export const Route = createFileRoute("/platform/payments")({
  validateSearch: (search: Record<string, unknown>): { f?: PaymentFilter } => ({
    f: FILTERS.includes(search.f as PaymentFilter) ? (search.f as PaymentFilter) : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Paiements d'abonnement") }] }),
  component: PaymentsRoute,
});

function PaymentsRoute() {
  const { f } = Route.useSearch();
  return <PlatformPaymentsPage filter={f} />;
}
