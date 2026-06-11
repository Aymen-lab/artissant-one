import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/quotes/$id")({
  head: () => ({ meta: [{ title: "Devis - PVALUX" }] }),
  component: QuoteRoute,
});

function QuoteRoute() {
  return <Outlet />;
}
