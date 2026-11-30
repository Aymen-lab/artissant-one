import { createFileRoute, Outlet } from "@tanstack/react-router";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/quotes/$id")({
  head: () => ({ meta: [{ title: pageTitle("Devis") }] }),
  component: QuoteRoute,
});

function QuoteRoute() {
  return <Outlet />;
}
