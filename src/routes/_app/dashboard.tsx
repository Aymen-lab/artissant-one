import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/dashboard")({
  head: () => ({ meta: [{ title: pageTitle("Accueil") }] }),
  component: DashboardPage,
});
