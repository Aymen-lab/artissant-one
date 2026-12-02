import { createFileRoute } from "@tanstack/react-router";
import { OffersPage } from "@/features/platform/OffersPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/platform/offers")({
  head: () => ({ meta: [{ title: pageTitle("Formules et offres") }] }),
  component: OffersPage,
});
