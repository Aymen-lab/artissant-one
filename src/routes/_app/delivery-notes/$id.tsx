import { createFileRoute } from "@tanstack/react-router";
import { DeliveryNoteDetailPage } from "@/features/delivery-notes/DeliveryNoteDetailPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/delivery-notes/$id")({
  head: () => ({ meta: [{ title: pageTitle("Bon de livraison") }] }),
  component: RouteComponent,
});

function RouteComponent() {
  const { id } = Route.useParams();
  return <DeliveryNoteDetailPage id={id} />;
}
