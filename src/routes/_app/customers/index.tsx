import { createFileRoute } from "@tanstack/react-router";
import { CustomersPage } from "@/features/customers/CustomersPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/customers/")({
  // The search text stays in the URL so returning from a customer keeps it (FR-079).
  // `new=1` opens the customer form (shell "Client" action, prototype ACT["new-client"]).
  validateSearch: (search: Record<string, unknown>): { q?: string; new?: 1 } => ({
    q: typeof search.q === "string" && search.q ? search.q : undefined,
    new: search.new === 1 || search.new === "1" ? 1 : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Clients") }] }),
  component: CustomersPage,
});
