import { useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { AlertCircle, MailCheck } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { AuthFrame } from "./AuthFrame";
import { authMessage } from "./auth-message";
import { AUTH_COPY as C } from "./auth.copy";
import { PASSWORD_MIN_LENGTH, passwordProblem } from "./password";

type Mode = "in" | "up" | "forgot";

// Google sign-in stays off until the provider is configured for the environment (VITE_AUTH_GOOGLE=1).
const GOOGLE_ENABLED = import.meta.env.VITE_AUTH_GOOGLE === "1";

/** Google "G" mark in its own colours (real brand icon, not redrawn). */
function GoogleMark() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ stroke: "none" }}>
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.63h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.8Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29V6.6H1.28a12 12 0 0 0 0 10.8l4.01-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.6 4.58 1.79l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.28 6.6l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77Z"
      />
    </svg>
  );
}

export function LoginPage() {
  const { redirect: target } = useSearch({ from: "/login" });
  const [mode, setMode] = useState<Mode>("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "forgot") {
        const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        // Same answer whether or not the address has an account; only rate limits are reported.
        if (e && /rate_limit/.test(e.code ?? "")) throw e;
        if (e) console.error("[auth] password reset request failed", e);
        setNotice(C.forgot.sent);
        return;
      }
      if (mode === "in") {
        const { error: e } = await supabase.auth.signInWithPassword({ email, password });
        if (e) throw e;
        window.location.href = target ?? "/dashboard";
        return;
      }
      const problem = passwordProblem(password);
      if (problem) {
        setError(C.passwordProblems[problem]);
        return;
      }
      const { data, error: e } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/dashboard` },
      });
      if (e) throw e;
      // With email confirmation enabled no session is returned yet: stay here and say so.
      if (data.session) {
        toast(C.created);
        window.location.href = "/dashboard";
        return;
      }
      setNotice(C.confirmEmail);
      setMode("in");
    } catch (e) {
      setError(authMessage(e as { message?: string; code?: string }));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setBusy(true);
    setError(null);
    const redirectTo =
      typeof window !== "undefined" ? `${window.location.origin}/dashboard` : undefined;
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (e) {
      setError(authMessage(e));
      setBusy(false);
    }
  };

  const banners = (
    <>
      {notice && (
        <div className="banner info" role="status" style={{ marginTop: 0 }}>
          <MailCheck className="i" aria-hidden="true" />
          <div className="grow">{notice}</div>
        </div>
      )}
      {error && (
        <div className="banner fault" role="alert" style={{ marginTop: 0 }}>
          <AlertCircle className="i" aria-hidden="true" />
          <div className="grow">{error}</div>
        </div>
      )}
    </>
  );

  const emailField = (
    <div className="field">
      <label htmlFor="login-email">{C.email}</label>
      <input
        id="login-email"
        className="inp"
        type="email"
        required
        autoComplete="email"
        inputMode="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
    </div>
  );

  if (mode === "forgot")
    return (
      <AuthFrame>
        <h1>{C.forgot.title}</h1>
        <p className="sub">{C.forgot.sub}</p>
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {banners}
          {emailField}
          <button type="submit" className="btn btn-dark" disabled={busy}>
            {busy ? C.forgot.busy : C.forgot.submit}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => switchMode("in")}>
            {C.forgot.back}
          </button>
        </form>
      </AuthFrame>
    );

  return (
    <AuthFrame>
      <h1>{C.title}</h1>
      <p className="sub">{C.sub}</p>

      <div className="segc" role="tablist" aria-label={C.modeLabel}>
        {(["in", "up"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            id={`auth-tab-${m}`}
            aria-selected={mode === m}
            aria-controls="auth-form"
            onClick={() => switchMode(m)}
          >
            {C.modes[m]}
          </button>
        ))}
      </div>

      <form
        id="auth-form"
        role="tabpanel"
        aria-labelledby={`auth-tab-${mode}`}
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {banners}
        {emailField}
        <div className="field">
          <label htmlFor="login-password">{C.password}</label>
          <input
            id="login-password"
            className="inp"
            type="password"
            required
            minLength={mode === "up" ? PASSWORD_MIN_LENGTH : undefined}
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            aria-describedby={mode === "up" ? "login-password-hint" : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {mode === "up" && (
            <span className="hint" id="login-password-hint">
              {C.passwordHintUp}
            </span>
          )}
        </div>
        <button type="submit" className="btn btn-dark" disabled={busy}>
          {busy ? C.busy[mode] : C.submit[mode]}
        </button>
        {mode === "in" && (
          <button type="button" className="btn btn-ghost" onClick={() => switchMode("forgot")}>
            {C.forgot.link}
          </button>
        )}
      </form>

      {GOOGLE_ENABLED && (
        <>
          <div className="auth-or" aria-hidden="true">
            {C.or}
          </div>
          <button type="button" className="btn auth-alt" disabled={busy} onClick={google}>
            <GoogleMark />
            {C.google}
          </button>
        </>
      )}
    </AuthFrame>
  );
}
