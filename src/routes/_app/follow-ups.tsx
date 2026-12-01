import { createFileRoute } from "@tanstack/react-router";
import { FollowUpsPage } from "@/features/follow-ups/FollowUpsPage";
import {
  ACTIONS_TABS,
  ACTIONS_WHEN,
  type ActionsTab,
  type ActionsWhen,
} from "@/features/follow-ups/follow-ups.helpers";
import { pageTitle } from "@/shared/lib/copy";

// Prototype `#/actions?w=&k=`: the category tab and the when-filter stay in the URL.
export const Route = createFileRoute("/_app/follow-ups")({
  validateSearch: (search: Record<string, unknown>): { k?: ActionsTab; w?: ActionsWhen } => ({
    k: ACTIONS_TABS.includes(search.k as ActionsTab) ? (search.k as ActionsTab) : undefined,
    w: ACTIONS_WHEN.includes(search.w as ActionsWhen) ? (search.w as ActionsWhen) : undefined,
  }),
  head: () => ({ meta: [{ title: pageTitle("Actions") }] }),
  component: FollowUpsPage,
});
