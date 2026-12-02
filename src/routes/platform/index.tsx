import { createFileRoute } from "@tanstack/react-router";
import { PlatformDashboardPage } from "@/features/platform/PlatformDashboardPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/platform/")({
  head: () => ({ meta: [{ title: pageTitle("Plateforme") }] }),
  component: PlatformDashboardPage,
});
