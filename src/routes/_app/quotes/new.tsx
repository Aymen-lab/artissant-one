import { createFileRoute } from "@tanstack/react-router";
import { NewQuotePage } from "@/features/quotes/NewQuotePage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/quotes/new")({
  head: () => ({ meta: [{ title: pageTitle("Nouveau devis") }] }),
  component: NewQuotePage,
});
