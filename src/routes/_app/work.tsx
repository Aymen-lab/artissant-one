import { createFileRoute } from "@tanstack/react-router";
import { WorkPage } from "@/features/work/WorkPage";

export const Route = createFileRoute("/_app/work")({
  head: () => ({ meta: [{ title: "Travaux - PVALUX" }] }),
  component: WorkPage,
});
