import { createFileRoute } from "@tanstack/react-router";
import { CustomerDetailPage } from "@/features/customers/CustomerDetailPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/customers/$id")({
  head: () => ({ meta: [{ title: pageTitle("Client") }] }),
  component: CustomerDetailRoute,
});

function CustomerDetailRoute() {
  const { id } = Route.useParams();
  return <CustomerDetailPage id={id} />;
}
