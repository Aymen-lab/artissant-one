import { createFileRoute, redirect } from "@tanstack/react-router";

// T110 / D11.1: the catalogue moved under Paramètres; old links keep working.
export const Route = createFileRoute("/_app/products")({
  beforeLoad: () => {
    throw redirect({ to: "/settings/catalogue", replace: true });
  },
});
