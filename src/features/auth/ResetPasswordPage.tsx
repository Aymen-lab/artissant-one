import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertCircle } from "lucide-react";
import { toast } from "sonner";

import { isPasswordRecovery, supabase } from "@/integrations/supabase/client";
import { AuthFrame } from "./AuthFrame";
import { AUTH_COPY } from "./auth.copy";
import { authMessage } from "./auth-message";
import { PASSWORD_MIN_LENGTH, passwordProblem } from "./password";

const C = AUTH_COPY.reset;

type State = "checking" | "ready" | "invalid";

/**
 * Target of the recovery e-mail. The Supabase client exchanges the link's `?code=` while it initialises
 * (PKCE: only in the browser that asked for the link). The form is offered only to that recovery session,
 * not to whoever happens to be signed in.
 */
export function ResetPasswordPage() {
  const [state, setState] = useState<State>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    const linkError = url.searchParams.get("error") ?? hash.get("error");
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setState(!linkError && data.session && isPasswordRecovery() ? "ready" : "invalid");
    });
    return () => {
      active = false;
    };
  }, []);

  const submit = async () => {
    setError(null);
    const problem = passwordProblem(password);
    if (problem) return setError(AUTH_COPY.passwordProblems[problem]);
    if (password !== confirm) return setError(C.mismatch);
    setBusy(true);
    try {
      const { error: e } = await supabase.auth.updateUser({ password });
      if (e) throw e;
      toast(C.done);
      window.location.href = "/dashboard";
    } catch (e) {
      setError(authMessage(e as { message?: string; code?: string }));
      setBusy(false);
    }
  };

  if (state === "invalid")
    return (
      <AuthFrame>
        <h1>{C.invalidTitle}</h1>
        <div className="banner fault" role="alert">
          <AlertCircle className="i" aria-hidden="true" />
          <div className="grow">{C.invalid}</div>
        </div>
        <div className="form">
          <Link to="/login" className="btn btn-dark">
            {C.again}
          </Link>
        </div>
      </AuthFrame>
    );

  return (
    <AuthFrame>
      <h1>{C.title}</h1>
      <p className="sub">{state === "checking" ? C.checking : C.sub}</p>
      {state === "ready" && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {error && (
            <div className="banner fault" role="alert" style={{ marginTop: 0 }}>
              <AlertCircle className="i" aria-hidden="true" />
              <div className="grow">{error}</div>
            </div>
          )}
          <div className="field">
            <label htmlFor="reset-password">{C.password}</label>
            <input
              id="reset-password"
              className="inp"
              type="password"
              required
              minLength={PASSWORD_MIN_LENGTH}
              autoComplete="new-password"
              aria-describedby="reset-password-hint"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <span className="hint" id="reset-password-hint">
              {AUTH_COPY.passwordHintUp}
            </span>
          </div>
          <div className="field">
            <label htmlFor="reset-password-confirm">{C.confirm}</label>
            <input
              id="reset-password-confirm"
              className="inp"
              type="password"
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-dark" disabled={busy}>
            {busy ? C.busy : C.submit}
          </button>
        </form>
      )}
    </AuthFrame>
  );
}
