import { createFileRoute } from "@tanstack/react-router";
import { PlatformSettingsPage } from "@/features/platform/PlatformSettingsPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/platform/settings")({
  head: () => ({ meta: [{ title: pageTitle("Paramètres commerciaux") }] }),
  component: PlatformSettingsPage,
});
