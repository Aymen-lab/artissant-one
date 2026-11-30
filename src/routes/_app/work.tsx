import { createFileRoute, redirect } from "@tanstack/react-router";

// T110 / D11.2: Travaux left the navigation; accepted work is the "Acceptés" quote filter.
export const Route = createFileRoute("/_app/work")({
  beforeLoad: () => {
    throw redirect({ to: "/quotes", search: { filter: "accepted" }, replace: true });
  },
});
