import { createFileRoute } from "@tanstack/react-router";
import { FollowUpsPage } from "@/features/follow-ups/FollowUpsPage";
import { ACTIONS_TABS, type ActionsTab } from "@/features/follow-ups/follow-ups.helpers";
import { pageTitle } from "@/shared/lib/copy";

// The category tab stays in the URL; the Urgent / Ã€ venir / Plus tard groups are sections (D06.6).
export const Route = createFileRoute("/_app/follow-ups")({
  validateSearch: (search: Record<string, unknown>): { k?: ActionsTab } => ({
    k: ACTIONS_TABS.includes(search.k as ActionsTab) ? (search.k as ActionsTab) : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Actions") }] }),
  component: FollowUpsPage,
});
