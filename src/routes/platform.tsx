import { createFileRoute, redirect } from "@tanstack/react-router";
import { PlatformLayout } from "@/features/platform/PlatformLayout";
import { supabase } from "@/integrations/supabase/client";
import { pageTitle } from "@/shared/lib/copy";

// Platform administration (decision D15.10): a separate route group. The database authorises every call
// (platform_admins membership + MFA); this layout only decides what to show.
export const Route = createFileRoute("/platform")({
  head: () => ({
    meta: [{ title: pageTitle("Plateforme") }, { name: "robots", content: "noindex" }],
  }),
  beforeLoad: async ({ location }) => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login", search: { redirect: location.pathname } });
  },
  component: PlatformLayout,
});
