import { createFileRoute } from "@tanstack/react-router";
import { AuditPage } from "@/features/platform/AuditPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/platform/audit")({
  head: () => ({ meta: [{ title: pageTitle("Journal") }] }),
  component: AuditPage,
});
