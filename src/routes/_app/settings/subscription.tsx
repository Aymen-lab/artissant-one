import { createFileRoute } from "@tanstack/react-router";
import { SubscriptionPage } from "@/features/subscription/SubscriptionPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/settings/subscription")({
  head: () => ({ meta: [{ title: pageTitle("Abonnement") }] }),
  component: SubscriptionPage,
});
