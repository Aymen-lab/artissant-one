import { toast } from "sonner";

import { COMMON_COPY } from "./copy";

/** Undo window of the prototype toast (design/full-ui/app.js `toast(t, undo)`). */
export const UNDO_DURATION_MS = 6000;

/**
 * Confirmation toast with an "Annuler" action, kept for 6 s so the user can take the step back.
 * The caller owns the reversal (a compensating RPC or a local state restore).
 */
export function toastUndo(message: string, onUndo: () => void) {
  return toast(message, {
    duration: UNDO_DURATION_MS,
    action: { label: COMMON_COPY.cancel, onClick: onUndo },
  });
}
