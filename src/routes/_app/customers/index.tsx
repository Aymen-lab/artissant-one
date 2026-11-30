import { createFileRoute } from "@tanstack/react-router";
import { CustomersPage } from "@/features/customers/CustomersPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/customers/")({
  head: () => ({ meta: [{ title: pageTitle("Clients") }] }),
  component: CustomersPage,
});
