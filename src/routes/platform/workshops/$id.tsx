import { createFileRoute } from "@tanstack/react-router";
import { WorkshopDetailPage } from "@/features/platform/WorkshopDetailPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/platform/workshops/$id")({
  head: () => ({ meta: [{ title: pageTitle("Atelier") }] }),
  component: WorkshopRoute,
});

function WorkshopRoute() {
  const { id } = Route.useParams();
  return <WorkshopDetailPage key={id} id={id} />;
}
