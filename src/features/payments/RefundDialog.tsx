import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { BDrawer } from "@/shared/components/BDrawer";
import { tnd, todayIso } from "@/shared/lib/format";
import { roundTnd } from "@/shared/lib/money";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "./payment-states";
import { fetchRefundPosition, recordRefund } from "./refunds.api";
import { PAYMENTS_COPY } from "./payments.copy";

const C = PAYMENTS_COPY.refundForm;
const METHODS = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[];
const asInput = (v: number) => tnd(v).replace(/\s/g, "");
const parseAmount = (s: string) => parseFloat(s.replace(/\s/g, "").replace(",", ".")) || 0;

/**
 * Refund drawer (I2, D06.5): pays back a trop-perçu or the refundable part of a cancelled job.
 * The cap is the server's refund_position, prefilled because it is the exact amount owed back;
 * issued invoices and payments are never changed.
 */
export function RefundDialog({
  quoteId,
  open,
  onOpenChange,
  onSuccess,
}: {
  quoteId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}) {
  const { data: position, isLoading } = useQuery({
    queryKey: ["refund-position", quoteId],
    enabled: open,
    queryFn: () => fetchRefundPosition(quoteId),
  });
  const cap = position?.refundable ?? 0;
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [done, setDone] = useState(true);
  const [doneOn, setDoneOn] = useState(todayIso());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!open || !position) return;
    setRequestId(crypto.randomUUID());
    setAmount(position.refundable > 0 ? asInput(position.refundable) : "");
    setMethod("transfer");
    setReference("");
    setNote("");
    setDone(true);
    setDoneOn(todayIso());
    setErr(null);
  }, [open, position]);

  const save = async () => {
    const value = parseAmount(amount);
    setErr(null);
    if (value <= 0) return setErr(C.amountMissing);
    if (value > cap + 0.0005) return setErr(C.overCap(tnd(cap)));
    setBusy(true);
    try {
      await recordRefund({
        quoteId,
        amount: roundTnd(value),
        method,
        reference,
        notes: note,
        completedOn: done ? doneOn : null,
        requestId,
      });
      toast(done ? C.savedDone : C.savedPending);
      onSuccess?.();
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error)?.message || PAYMENTS_COPY.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={C.title}
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            {PAYMENTS_COPY.form.cancel}
          </button>
          <button
            type="button"
            className="btn btn-dark"
            disabled={busy || isLoading || cap <= 0}
            onClick={() => void save()}
          >
            {busy ? PAYMENTS_COPY.form.saving : C.confirm}
          </button>
        </>
      }
    >
      <p className="muted" style={{ margin: "0 0 14px" }}>
        {isLoading ? PAYMENTS_COPY.loading : C.body(tnd(cap))}
      </p>
      <div className="form">
        <div className="field">
          <span className="flabel">{C.method}</span>
          <div className="segc" role="group" aria-label={C.method}>
            {METHODS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === method}
                onClick={() => setMethod(m)}
              >
                {PAYMENT_METHOD_LABELS[m]}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="ra">{C.amount}</label>
          <input
            className="inp num"
            id="ra"
            inputMode="decimal"
            value={amount}
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? "raErr" : undefined}
            onChange={(e) => {
              setAmount(e.target.value);
              setErr(null);
            }}
          />
          {err && (
            <span className="err" id="raErr" role="alert">
              {err}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor="rr">{C.reference}</label>
          <input
            className="inp"
            id="rr"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </div>
        <label className="check">
          <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />
          <span>{C.done}</span>
        </label>
        {done ? (
          <div className="field">
            <label htmlFor="rd">{C.doneOn}</label>
            <input
              className="inp"
              id="rd"
              type="date"
              max={todayIso()}
              value={doneOn}
              onChange={(e) => setDoneOn(e.target.value)}
            />
          </div>
        ) : (
          <p className="hint muted" style={{ margin: 0, fontSize: 12.5 }}>
            {C.pendingHint}
          </p>
        )}
        <div className="field">
          <label htmlFor="rn">{C.note}</label>
          <input className="inp" id="rn" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
    </BDrawer>
  );
}
