import { useState } from "react";
import { toast } from "sonner";

import { tnd, dfmt, todayIso } from "@/shared/lib/format";
import { PAYMENT_METHOD_LABELS, normalizeMethod } from "./payment-states";
import { cancelRefund, completeRefund, type RefundRow } from "./refunds.api";
import { PAYMENTS_COPY } from "./payments.copy";

const C = PAYMENTS_COPY.refunds;

/** Refund history of one job: pending refunds can be completed or cancelled; the rest is history. */
export function RefundRows({
  refunds,
  canManage,
  onChanged,
}: {
  refunds: RefundRow[];
  canManage: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<{ id: string; reason: string } | null>(null);
  if (refunds.length === 0) return null;

  const act = async (id: string, fn: () => Promise<void>, done: string) => {
    setBusy(id);
    try {
      await fn();
      toast(done);
      onChanged();
    } catch (e) {
      toast.error((e as Error)?.message || PAYMENTS_COPY.failed);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ marginTop: 16 }}>
      <h3 style={{ fontSize: 14, margin: "0 0 6px" }}>{C.title}</h3>
      <ul className="plain" style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {refunds.map((r) => (
          <li key={r.id} className="mrow" style={{ alignItems: "flex-start", gap: 10 }}>
            <span>
              {PAYMENT_METHOD_LABELS[normalizeMethod(r.method)]} ·{" "}
              {r.reason === "cancellation" ? C.cancellation : C.overpayment}
              <br />
              <small className="muted">
                {C.states[r.status]}
                {r.completed_on ? ` · ${dfmt(r.completed_on)}` : ""}
                {r.reference ? ` · ${r.reference}` : ""}
                {r.cancel_reason ? ` · ${r.cancel_reason}` : ""}
              </small>
              {canManage && r.status === "pending" && (
                <span style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  <button
                    type="button"
                    className="chip"
                    disabled={busy === r.id}
                    onClick={() =>
                      void act(r.id, () => completeRefund(r.id, todayIso()), C.completedDone)
                    }
                  >
                    {C.complete}
                  </button>
                  <button
                    type="button"
                    className="chip"
                    disabled={busy === r.id}
                    onClick={() => setCancelling({ id: r.id, reason: "" })}
                  >
                    {C.cancel}
                  </button>
                </span>
              )}
              {cancelling?.id === r.id && (
                <span className="field" style={{ marginTop: 8 }}>
                  <label htmlFor={`rc-${r.id}`}>{C.cancelReason}</label>
                  <input
                    className="inp"
                    id={`rc-${r.id}`}
                    value={cancelling.reason}
                    onChange={(e) => setCancelling({ id: r.id, reason: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ marginTop: 6 }}
                    disabled={busy === r.id || !cancelling.reason.trim()}
                    onClick={() =>
                      void act(
                        r.id,
                        () => cancelRefund(r.id, cancelling.reason.trim()),
                        C.cancelledDone,
                      ).then(() => setCancelling(null))
                    }
                  >
                    {C.cancel}
                  </button>
                </span>
              )}
            </span>
            <b
              className="num"
              style={r.status === "cancelled" ? { textDecoration: "line-through" } : undefined}
            >
              − {tnd(r.amount)}
            </b>
          </li>
        ))}
      </ul>
    </div>
  );
}
