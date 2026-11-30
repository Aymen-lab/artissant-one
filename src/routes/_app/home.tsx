import { createFileRoute, redirect } from "@tanstack/react-router";

// T110: "Accueil" is served by /dashboard (research.md: paths kept, labels change).
export const Route = createFileRoute("/_app/home")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard", replace: true });
  },
});
