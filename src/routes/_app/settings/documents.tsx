import { createFileRoute } from "@tanstack/react-router";
import { DocumentSettingsPage } from "@/features/settings/DocumentSettingsPage";
import { pageTitle } from "@/shared/lib/copy";

// Paramètres › Mise en page des documents (prototype `#/parametres/documents`).
export const Route = createFileRoute("/_app/settings/documents")({
  head: () => ({ meta: [{ title: pageTitle("Mise en page des documents") }] }),
  component: DocumentSettingsPage,
});
