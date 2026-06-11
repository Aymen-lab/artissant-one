import { createFileRoute } from "@tanstack/react-router";
import { NewQuotePage } from "@/features/quotes/NewQuotePage";

export const Route = createFileRoute("/_app/quotes/new")({
  head: () => ({ meta: [{ title: "Nouveau devis - PVALUX" }] }),
  component: NewQuotePage,
});
