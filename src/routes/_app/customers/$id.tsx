import { createFileRoute } from "@tanstack/react-router";
import { CustomerDetailPage, type CustomerTab } from "@/features/customers/CustomerDetailPage";
import { pageTitle } from "@/shared/lib/copy";

const TABS: CustomerTab[] = ["devis", "factures", "paiements", "infos"];

export const Route = createFileRoute("/_app/customers/$id")({
  // The tab stays in the URL like the prototype (`#/clients/:id?t=`).
  validateSearch: (search: Record<string, unknown>): { t?: CustomerTab } => ({
    t: TABS.includes(search.t as CustomerTab) ? (search.t as CustomerTab) : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Client") }] }),
  component: CustomerDetailRoute,
});

function CustomerDetailRoute() {
  const { id } = Route.useParams();
  const { t = "devis" } = Route.useSearch();
  const nav = Route.useNavigate();
  return (
    <CustomerDetailPage
      id={id}
      tab={t}
      onTab={(k) => nav({ search: k === "devis" ? {} : { t: k }, replace: true })}
    />
  );
}
