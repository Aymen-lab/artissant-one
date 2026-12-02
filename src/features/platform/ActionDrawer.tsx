import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { BDrawer } from "@/shared/components/BDrawer";
import { PLATFORM_COPY as C } from "@/features/subscription/subscription.copy";

/**
 * Confirmation drawer for an operator action. Sensitive actions require a reason (kept in the audit journal);
 * the database refuses them without one too.
 */
export function ActionDrawer({
  open,
  onOpenChange,
  title,
  lead,
  children,
  submitLabel,
  reasonRequired = true,
  danger,
  disabled,
  onSubmit,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  lead?: string;
  children?: ReactNode;
  submitLabel?: string;
  reasonRequired?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onSubmit: (reason: string) => Promise<unknown>;
  onDone?: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await onSubmit(reason.trim());
      toast(C.saved);
      onOpenChange(false);
      onDone?.();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={lead}
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            {C.cancel}
          </button>
          <button
            type="button"
            className={danger ? "btn btn-danger" : "btn btn-dark"}
            disabled={busy || disabled || (reasonRequired && reason.trim().length < 3)}
            onClick={() => void submit()}
          >
            {submitLabel ?? C.confirm}
          </button>
        </>
      }
    >
      <div className="form">
        {children}
        {reasonRequired && (
          <div className="field">
            <label htmlFor="actionReason">{C.reason}</label>
            <textarea
              id="actionReason"
              className="inp"
              rows={3}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <span className="hint">{C.reasonHint}</span>
          </div>
        )}
      </div>
    </BDrawer>
  );
}
