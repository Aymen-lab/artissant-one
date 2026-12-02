import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { AUTH_COPY } from "@/features/auth/auth.copy";
import { authMessage } from "@/features/auth/auth-message";
import { PASSWORD_MIN_LENGTH, passwordProblem } from "@/features/auth/password";

const C = AUTH_COPY.change;

/** Paramètres › Mot de passe: the signed-in user changes their own password (no e-mail needed). */
export function PasswordCard() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    const problem = passwordProblem(password);
    if (problem) return setError(AUTH_COPY.passwordProblems[problem]);
    if (password !== confirm) return setError(AUTH_COPY.reset.mismatch);
    setBusy(true);
    try {
      const { error: e } = await supabase.auth.updateUser({ password });
      if (e) throw e;
      toast(C.done);
      setPassword("");
      setConfirm("");
    } catch (e) {
      setError(authMessage(e as { message?: string; code?: string }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mcard card-pad">
      <h2 style={{ marginBottom: 6 }}>{C.title}</h2>
      <p className="muted" style={{ margin: "0 0 14px" }}>
        {C.sub}
      </p>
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
          <label htmlFor="change-password">{C.password}</label>
          <input
            id="change-password"
            className="inp"
            type="password"
            required
            minLength={PASSWORD_MIN_LENGTH}
            autoComplete="new-password"
            aria-describedby="change-password-hint"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <span className="hint" id="change-password-hint">
            {AUTH_COPY.passwordHintUp}
          </span>
        </div>
        <div className="field">
          <label htmlFor="change-password-confirm">{C.confirm}</label>
          <input
            id="change-password-confirm"
            className="inp"
            type="password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <div>
          <button type="submit" className="btn btn-dark" disabled={busy}>
            {busy ? C.busy : C.submit}
          </button>
        </div>
      </form>
    </div>
  );
}
