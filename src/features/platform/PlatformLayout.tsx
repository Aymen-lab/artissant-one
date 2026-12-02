import { useEffect, useState, type ReactNode } from "react";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CreditCard,
  LayoutDashboard,
  LogOut,
  ScrollText,
  Settings,
  ShieldCheck,
  Tags,
  type LucideIcon,
} from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { platformWhoami } from "@/features/subscription/subscription.api";
import { PLATFORM_COPY as C } from "@/features/subscription/subscription.copy";
import { AuthFrame } from "@/features/auth/AuthFrame";

type NavItem = { to: string; label: string; icon: LucideIcon; exact?: boolean };

const NAV: NavItem[] = [
  { to: "/platform", label: C.nav.dashboard, icon: LayoutDashboard, exact: true },
  { to: "/platform/workshops", label: C.nav.workshops, icon: Building2 },
  { to: "/platform/payments", label: C.nav.payments, icon: CreditCard },
  { to: "/platform/offers", label: C.nav.offers, icon: Tags },
  { to: "/platform/settings", label: C.nav.settings, icon: Settings },
  { to: "/platform/audit", label: C.nav.audit, icon: ScrollText },
];

/** Gate (administrator + MFA session), then the operator shell. */
export function PlatformLayout() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const nav = useNavigate();
  // Same rule as the route guard, which does not run on the server render or when the session ends.
  useEffect(() => {
    if (!loading && !user && pathname.startsWith("/platform"))
      nav({ to: "/login", search: { redirect: pathname }, replace: true });
  }, [loading, user, nav, pathname]);
  const {
    data: me,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["platform", "whoami", user?.id],
    enabled: !!user,
    queryFn: platformWhoami,
  });

  if (loading || !user || isLoading) return <Centered>{C.loading}</Centered>;
  if (error)
    return (
      <Centered>
        <p>{C.loadError}</p>
        <button type="button" className="btn" onClick={() => refetch()}>
          {C.retry}
        </button>
      </Centered>
    );
  if (!me?.is_admin) return <Denied />;
  if (me.aal !== "aal2") return <MfaStep onVerified={() => refetch()} />;
  return <Shell />;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div
      className="grid min-h-screen place-items-center text-muted-foreground"
      style={{ textAlign: "center" }}
    >
      <div className="stack" style={{ gap: 12, justifyItems: "center" }}>
        {children}
      </div>
    </div>
  );
}

function Denied() {
  return (
    <AuthFrame>
      <h1>{C.denied.title}</h1>
      <p className="sub">{C.denied.body}</p>
      <a className="btn" href="/dashboard" style={{ marginTop: 18 }}>
        {C.denied.back}
      </a>
    </AuthFrame>
  );
}

type Enrolment = { factorId: string; qr: string; secret: string };

/**
 * Second factor (TOTP). An administrator without a verified factor enrols one; otherwise a code from the
 * existing factor raises the session to aal2. The database refuses every platform call before that.
 */
function MfaStep({ onVerified }: { onVerified: () => void }) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: e } = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      if (e) return setError(C.mfa.enrollError);
      const verified = data.totp.find((f) => f.status === "verified");
      if (verified) return setFactorId(verified.id);
      // Abandoned enrolments are removed so the user always scans the code shown now.
      for (const f of data.all.filter((x) => x.factor_type === "totp" && x.status !== "verified")) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data: en, error: enErr } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Artissant-One plateforme",
      });
      if (cancelled) return;
      if (enErr || !en) return setError(C.mfa.enrollError);
      setFactorId(en.id);
      setEnrolment({ factorId: en.id, qr: en.totp.qr_code, secret: en.totp.secret });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const verify = async () => {
    if (!factorId) return;
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code: code.trim(),
    });
    setBusy(false);
    if (e) return setError(C.mfa.invalid);
    onVerified();
  };

  return (
    <AuthFrame>
      <h1>
        <ShieldCheck
          className="i"
          aria-hidden="true"
          style={{ verticalAlign: -3, marginInlineEnd: 8 }}
        />
        {C.mfa.title}
      </h1>
      <p className="sub">{enrolment ? C.mfa.enrollLead : C.mfa.verifyLead}</p>
      {enrolment && (
        <div className="stack" style={{ gap: 10, marginTop: 14 }}>
          <img
            src={enrolment.qr}
            alt=""
            width={180}
            height={180}
            style={{ background: "#fff", borderRadius: 8 }}
          />
          <div className="field">
            <span className="flabel">{C.mfa.secret}</span>
            <code className="num" data-testid="totp-secret" style={{ wordBreak: "break-all" }}>
              {enrolment.secret}
            </code>
          </div>
        </div>
      )}
      <form
        className="form"
        style={{ marginTop: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          void verify();
        }}
      >
        <div className="field">
          <label htmlFor="totp">{C.mfa.code}</label>
          <input
            id="totp"
            className="inp num"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            autoFocus
          />
          {error && (
            <span className="err" role="alert">
              {error}
            </span>
          )}
        </div>
        <button
          type="submit"
          className="btn btn-dark"
          disabled={busy || code.length !== 6 || !factorId}
        >
          {C.mfa.submit}
        </button>
      </form>
    </AuthFrame>
  );
}

function Shell() {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const isCurrent = (i: NavItem) =>
    i.exact ? pathname === i.to || pathname === `${i.to}/` : pathname.startsWith(i.to);
  const logout = async () => {
    await signOut();
    qc.clear();
    nav({ to: "/login" });
  };
  return (
    <div className="app">
      <aside className="side on-navy no-print" aria-label={C.brand}>
        <Link className="ws" to="/platform">
          <span className="ws-mark">A1</span>
          <span>{C.brand}</span>
        </Link>
        <nav className="nav" style={{ marginTop: 14 }}>
          {NAV.map((i) => (
            <Link key={i.to} to={i.to} aria-current={isCurrent(i) ? "page" : undefined}>
              <i.icon className="i" aria-hidden="true" />
              {i.label}
            </Link>
          ))}
        </nav>
        <div className="side-foot">
          <span className="av">{(user?.email ?? "?").slice(0, 1).toUpperCase()}</span>
          <div
            style={{
              fontWeight: 550,
              fontSize: 13,
              minWidth: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {user?.email}
            <small>
              <button
                type="button"
                onClick={() => void logout()}
                style={{ all: "unset", cursor: "pointer", textDecoration: "underline" }}
              >
                {C.logout}
              </button>
            </small>
          </div>
        </div>
      </aside>
      <div className="main">
        <main className="content" id="main" tabIndex={-1}>
          <div className="m-only" style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b>{C.brand}</b>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label={C.logout}
                onClick={() => void logout()}
              >
                <LogOut className="i" aria-hidden="true" />
              </button>
            </div>
            <div className="tabs" role="navigation" aria-label={C.brand} style={{ marginTop: 8 }}>
              {NAV.map((i) => (
                <button
                  key={i.to}
                  type="button"
                  aria-selected={isCurrent(i)}
                  onClick={() => nav({ to: i.to })}
                >
                  {i.label}
                </button>
              ))}
            </div>
          </div>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
