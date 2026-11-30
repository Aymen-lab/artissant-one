import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/settings/")({
  head: () => ({ meta: [{ title: pageTitle("Paramètres") }] }),
  component: SettingsPage,
});
