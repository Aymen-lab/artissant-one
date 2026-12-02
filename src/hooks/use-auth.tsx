import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { can as canRole, isAppRole, type ActionKey, type AppRole } from "@/shared/lib/permissions";
import { fetchMySubscription, type MySubscription } from "@/features/subscription/subscription.api";

type Profile = {
  id: string;
  company_id: string | null;
  full_name: string | null;
  email: string | null;
};

type AuthCtx = {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  /** Role of the signed-in user in `profile.company_id` (T024). The database stays authoritative. */
  role: AppRole | null;
  /** The company's subscription (decision D15); undefined while loading. */
  subscription: MySubscription | null | undefined;
  /** Role and subscription access. Read-only workshops keep account management only. */
  can: (action: ActionKey) => boolean;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

async function fetchProfile(uid: string) {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
  if (error) throw error;
  return (data as Profile) ?? null;
}

async function fetchRole(uid: string, companyId: string): Promise<AppRole | null> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", uid)
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) throw error;
  return isAppRole(data?.role) ? data.role : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = async (uid: string) => {
    try {
      let next = await fetchProfile(uid);
      // An invited Admin/Sales user has no company until the invitation is accepted (T020).
      if (next && !next.company_id) {
        const { data: companyId, error } = await supabase.rpc("accept_member_invitation");
        if (error) console.error("[auth] invitation acceptance failed", error);
        if (companyId) next = await fetchProfile(uid);
      }
      setProfile(next);
      setRole(next?.company_id ? await fetchRole(uid, next.company_id) : null);
    } catch (error) {
      console.error("[auth] failed to load profile", error);
      setProfile(null);
      setRole(null);
    }
  };

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (s?.user) {
        setTimeout(() => loadProfile(s.user.id), 0);
      } else {
        setProfile(null);
        setRole(null);
      }
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session?.user) loadProfile(data.session.user.id).finally(() => setLoading(false));
      else setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  const { data: subscription } = useQuery({
    queryKey: ["subscription", profile?.company_id],
    enabled: !!profile?.company_id && !!role,
    queryFn: fetchMySubscription,
    staleTime: 60_000,
  });

  const value: AuthCtx = {
    user: session?.user ?? null,
    session,
    profile,
    role,
    subscription,
    can: (action) => canRole(action, role, subscription?.access ?? null),
    loading,
    refreshProfile: async () => {
      if (session?.user) await loadProfile(session.user.id);
    },
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside provider");
  return v;
}
