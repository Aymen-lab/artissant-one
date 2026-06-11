import { createFileRoute } from "@tanstack/react-router";
import { FollowUpsPage } from "@/features/follow-ups/FollowUpsPage";

export const Route = createFileRoute("/_app/follow-ups")({
  head: () => ({ meta: [{ title: "Relances - PVALUX" }] }),
  component: FollowUpsPage,
});
