import { createFileRoute } from "@tanstack/react-router";
import { QuotesPage } from "@/features/quotes/QuotesPage";

export const Route = createFileRoute("/_app/quotes/")({
  head: () => ({ meta: [{ title: "Devis - PVALUX" }] }),
  component: QuotesPage,
});
