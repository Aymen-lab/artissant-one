import { createFileRoute } from "@tanstack/react-router";
import { DeliveryNotesPage } from "@/features/delivery-notes/DeliveryNotesPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/delivery-notes/")({
  head: () => ({ meta: [{ title: pageTitle("Bons de livraison") }] }),
  component: DeliveryNotesPage,
});
