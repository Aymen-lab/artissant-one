import { createFileRoute } from "@tanstack/react-router";
import { WorkPage } from "@/features/work/WorkPage";
import { pageTitle } from "@/shared/lib/copy";

// D13.3: Travaux is back in the navigation (prototype `#/travaux`).
export const Route = createFileRoute("/_app/work")({
  head: () => ({ meta: [{ title: pageTitle("Travaux") }] }),
  component: WorkPage,
});
