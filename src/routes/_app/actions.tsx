import { createFileRoute, redirect } from "@tanstack/react-router";

// "Actions" is served by /follow-ups; the prototype tab (?k=) and when-filter (?w=) carry over.
export const Route = createFileRoute("/_app/actions")({
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/follow-ups", search: search as never, replace: true });
  },
});
