import { createFileRoute } from "@tanstack/react-router";
import { DeliveryNoteDetailPage } from "@/features/delivery-notes/DeliveryNoteDetailPage";

export const Route = createFileRoute("/_app/delivery-notes/$id")({
  component: RouteComponent,
});

function RouteComponent() {
  const { id } = Route.useParams();
  return <DeliveryNoteDetailPage id={id} />;
}
