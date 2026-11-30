import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoginPage } from "@/features/auth/LoginPage";
import { supabase } from "@/integrations/supabase/client";
import { pageTitle } from "@/shared/lib/copy";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: pageTitle("Connexion") }] }),
  component: LoginPage,
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ to: "/dashboard" });
  },
});
