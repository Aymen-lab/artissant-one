import { createFileRoute } from "@tanstack/react-router";
import { CustomerDetailPage } from "@/features/customers/CustomerDetailPage";

export const Route = createFileRoute("/_app/customers/$id")({
  head: () => ({ meta: [{ title: "Client - PVALUX" }] }),
  component: CustomerDetailRoute,
});

function CustomerDetailRoute() {
  const { id } = Route.useParams();
  return <CustomerDetailPage id={id} />;
}
