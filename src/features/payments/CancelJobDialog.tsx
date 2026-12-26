import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { toast } from "sonner";

import { BDrawer } from "@/shared/components/BDrawer";
import { tnd, todayIso } from "@/shared/lib/format";
import { roundTnd, subtractTnd } from "@/shared/lib/money";
import { cancelJob, fetchRefundPosition } from "./refunds.api";
import { PAYMENTS_COPY } from "./payments.copy";

const C = PAYMENTS_COPY.cancelJob;
const parseAmount = (s: string) =>
  s.trim() === "" ? null : parseFloat(s.replace(/\s/g, "").replace(",", "."));

/**
 * Job cancellation (I2, D06.5 / D17.7): consequence summary, then an explicit retained amount.
 * The retained amount has no default — what is refunded is never assumed to be everything collected.
 */
export function CancelJobDialog({
  quoteId,
  contract,
  hasInvoice,
  openAmendment,
  open,
  onOpenChange,
  onDone,
}: {
  quoteId: string;
  contract: number;
  hasInvoice: boolean;
  openAmendment: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}) {
  const { data: pos } = useQuery({
    queryKey: ["refund-position", quoteId],
    enabled: open,
    queryFn: () => fetchRefundPosition(quoteId),
  });
  const [retained, setRetained] = useState("");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(todayIso());
  const [retainedErr, setRetainedErr] = useState<string | null>(null);
  const [reasonErr, setReasonErr] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRetained("");
    setReason("");
    setDate(todayIso());
    setRetainedErr(null);
    setReasonErr(false);
  }, [open]);

  const net = pos ? subtractTnd(pos.collected, pos.refunded) : 0;
  const max = Math.max(0, Math.min(contract, net));
  const value = parseAmount(retained);
  const refundable =
    value != null && !Number.isNaN(value) ? Math.max(0, subtractTnd(net, value)) : null;
  const blocked = hasInvoice
    ? C.invoiceBlock
    : openAmendment
      ? C.amendmentBlock
      : pos && pos.pending > 0
        ? C.pendingBlock
        : null;

  const confirm = async () => {
    setRetainedErr(null);
    setReasonErr(false);
    if (value == null || Number.isNaN(value) || value < 0) return setRetainedErr(C.retainedMissing);
    if (value > max + 0.0005) return setRetainedErr(C.retainedOver(tnd(max)));
    if (!reason.trim()) return setReasonErr(true);
    setBusy(true);
    try {
      await cancelJob({ quoteId, reason: reason.trim(), retained: roundTnd(value), date });
      toast(C.done);
      onDone?.();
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
            {C.back}
          </button>
          <button
            type="button"
            className="btn btn-dark"
            disabled={busy || !pos || !!blocked}
            onClick={() => void confirm()}
          >
            {C.confirm}
          </button>
        </>
      }
    >
      <dl className="dl">
        <div>
          <dt>{C.contract}</dt>
          <dd className="num">{tnd(contract)} TND</dd>
        </div>
        <div>
          <dt>{C.collected}</dt>
          <dd className="num">{tnd(pos?.collected ?? 0)} TND</dd>
        </div>
        {!!pos?.refunded && (
          <div>
            <dt>{C.refunded}</dt>
            <dd className="num">− {tnd(pos.refunded)}</dd>
          </div>
        )}
        {!!pos?.pending && (
          <div>
            <dt>{C.pending}</dt>
            <dd className="num">{tnd(pos.pending)} TND</dd>
          </div>
        )}
      </dl>
      {blocked ? (
        <div className="banner warn" role="alert" style={{ marginTop: 16 }}>
          <CircleAlert className="i" aria-hidden="true" />
          <div className="grow">{blocked}</div>
        </div>
      ) : (
        <div className="form" style={{ marginTop: 16 }}>
          <div className="field">
            <label htmlFor="cjr">{C.retained}</label>
            <input
              className="inp num"
              id="cjr"
              inputMode="decimal"
              value={retained}
              aria-invalid={retainedErr ? true : undefined}
              aria-describedby="cjrHint"
              onChange={(e) => {
                setRetained(e.target.value);
                setRetainedErr(null);
              }}
            />
            <span className="hint" id="cjrHint">
              {C.retainedHint}
            </span>
            {retainedErr && (
              <span className="err" role="alert">
                {retainedErr}
              </span>
            )}
          </div>
          <div className="mrow">
            <span>{C.refundable}</span>
            <b className="num">{refundable == null ? "—" : `${tnd(refundable)} TND`}</b>
          </div>
          <div className="field">
            <label htmlFor="cjm">{C.reason}</label>
            <input
              className="inp"
              id="cjm"
              value={reason}
              aria-invalid={reasonErr ? true : undefined}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonErr(false);
              }}
            />
            {reasonErr && (
              <span className="err" role="alert">
                {C.reasonMissing}
              </span>
            )}
          </div>
          <div className="field">
            <label htmlFor="cjd">{C.date}</label>
            <input
              className="inp"
              id="cjd"
              type="date"
              max={todayIso()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            {C.after}
          </p>
        </div>
      )}
    </BDrawer>
  );
}
