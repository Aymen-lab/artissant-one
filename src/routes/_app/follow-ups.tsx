import { createFileRoute } from "@tanstack/react-router";
import { FollowUpsPage } from "@/features/follow-ups/FollowUpsPage";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/_app/follow-ups")({
  head: () => ({ meta: [{ title: pageTitle("Actions") }] }),
  component: FollowUpsPage,
});
