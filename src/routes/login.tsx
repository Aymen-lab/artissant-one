import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoginPage } from "@/features/auth/LoginPage";
import { supabase } from "@/integrations/supabase/client";
import { pageTitle } from "@/shared/lib/copy";

/** Only an internal path (no scheme, no protocol-relative URL) is accepted after sign-in. */
const safeRedirect = (value: unknown) =>
  typeof value === "string" && /^\/(?![/\\])/.test(value) ? value : undefined;

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: pageTitle("Connexion") }] }),
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: safeRedirect(search.redirect),
  }),
  component: LoginPage,
  beforeLoad: async ({ search }) => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ href: search.redirect ?? "/dashboard" });
  },
});
