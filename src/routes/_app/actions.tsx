import { createFileRoute, redirect } from "@tanstack/react-router";

// T110: "Actions" is served by /follow-ups until Phase 6 replaces the page.
export const Route = createFileRoute("/_app/actions")({
  beforeLoad: () => {
    throw redirect({ to: "/follow-ups", replace: true });
  },
});
