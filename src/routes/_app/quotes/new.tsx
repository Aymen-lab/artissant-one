import { createFileRoute } from "@tanstack/react-router";
import { NewQuotePage } from "@/features/quotes/NewQuotePage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/quotes/new")({
  head: () => ({ meta: [{ title: pageTitle("Nouveau devis") }] }),
  // `c`: customer preselected from a customer page (prototype "#/devis/nouveau?c=").
  validateSearch: (search: Record<string, unknown>): { c?: string } =>
    typeof search.c === "string" && search.c ? { c: search.c } : {},
  component: NewQuotePage,
});
