import { createFileRoute } from "@tanstack/react-router";
import { WorkshopsPage } from "@/features/platform/WorkshopsPage";
import type { SubscriptionStatus } from "@/features/subscription/subscription.api";
import { pageTitle } from "@/shared/lib/copy";

const STATUSES: readonly SubscriptionStatus[] = [
  "trialing",
  "active",
  "past_due",
  "expired",
  "cancelled",
  "suspended",
  "complimentary",
];

export const Route = createFileRoute("/platform/workshops/")({
  validateSearch: (search: Record<string, unknown>): { s?: SubscriptionStatus } => ({
    s: STATUSES.includes(search.s as SubscriptionStatus)
      ? (search.s as SubscriptionStatus)
      : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Ateliers") }] }),
  component: WorkshopsRoute,
});

function WorkshopsRoute() {
  const { s } = Route.useSearch();
  return <WorkshopsPage status={s} />;
}
