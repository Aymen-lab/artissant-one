import { AUTH_COPY as C } from "./auth.copy";

/** Supabase auth messages are English; show the French one for the common case. */
export function authMessage(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return C.failed;
  if (
    error.code === "invalid_credentials" ||
    /invalid login credentials/i.test(error.message ?? "")
  )
    return C.invalidCredentials;
  if (error.code && C.errors[error.code]) return C.errors[error.code];
  return C.failed;
}
