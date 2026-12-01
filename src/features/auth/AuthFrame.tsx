import type { ReactNode } from "react";

import { BRAND } from "@/shared/lib/copy";
import { AUTH_COPY as C } from "./auth.copy";

/** Brand mark as in the sidebar workspace switcher (prototype `.ws-mark`). */
function Brand({ className }: { className: string }) {
  return (
    <div className={className}>
      <span className="ws-mark" aria-hidden="true">
        A1
      </span>
      {BRAND}
    </div>
  );
}

/**
 * Frame for the screens outside the app shell (sign-in, first run): the navy sidebar column with
 * the product line, and the white work surface with one centred task.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-side" aria-label={BRAND}>
        <Brand className="auth-brand" />
        <div className="auth-pitch">
          <p>{C.pitch}</p>
          <p>{C.pitchSub}</p>
        </div>
        <small>{C.rights(new Date().getFullYear())}</small>
      </aside>
      <main className="auth-main" id="main">
        <div className="auth-panel">
          <Brand className="auth-mobile-brand" />
          {children}
        </div>
      </main>
    </div>
  );
}
