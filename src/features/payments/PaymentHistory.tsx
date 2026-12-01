import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Banknote,
  CircleX,
  CreditCard,
  FileText,
  Landmark,
  Receipt,
  RotateCcw,
  Undo2,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { StateChip } from "@/components/ui/state-chip";
import { BDrawer } from "@/shared/components/BDrawer";
import { Kebab, type KebabItem } from "@/shared/bplus";
import { dfmt, tnd, todayIso } from "@/shared/lib/format";
import { PAYMENT_STATE, stateToken } from "@/shared/lib/state-tokens";
import { roundTnd } from "@/shared/lib/money";
import { toastUndo } from "@/shared/lib/toast";
import type { PaymentRecord } from "./PaymentDialog";
import {
  PAYMENT_METHOD_LABELS,
  isPendingMethod,
  methodLabel,
  normalizeMethod,
  paymentState,
  type PaymentMethod,
} from "./payment-states";
import {
  confirmPaymentCollection,
  createPayment,
  fetchIssuedAllocations,
  fetchReplacementPayment,
  recordQuoteDeposit,
  rejectPayment,
  reversePayment,
  revertPaymentCollection,
  voidPayment,
} from "./payments.api";
import { PAYMENTS_COPY as C } from "./payments.copy";

const ICON: Record<PaymentMethod, LucideIcon> = {
  cash: Banknote,
  cheque: Receipt,
  traite: FileText,
  transfer: Landmark,
  card: CreditCard,
  other: Wallet,
};

const METHODS = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[];
const asInput = (v: number) => tnd(v).replace(/\s/g, "");
const parseAmount = (s: string) => parseFloat(s.replace(/\s/g, "").replace(",", ".")) || 0;

export type PaymentTableRow = PaymentRecord & { customer?: string | null };

/**
 * Payment rows of the prototype `paymentTable()` (sales.js) with the actions allowed by their
 * state: pending → "Confirmer l'encaissement", kebab "Marquer rejeté" / "Corriger";
 * collected → kebab "Corriger". Shared by Paiements, invoices and quote advances.
 */
export function PaymentRows<T extends PaymentTableRow>({
  payments,
  readOnly,
  onChanged,
  emptyText,
  showCustomer,
  doc,
  actions = true,
  loading,
  loadingText,
  error,
  errorText,
}: {
  payments: T[];
  readOnly?: boolean;
  onChanged: () => void;
  /** @deprecated Pending entries are corrected, not edited (prototype paymentTable). */
  onEdit?: (payment: PaymentRecord) => void;
  emptyText: string;
  /** Prefix the document line with the customer name (Paiements page). */
  showCustomer?: boolean;
  /** Invoice or quote number shown under the method (text or a link). */
  doc?: (payment: T) => ReactNode;
  /** `false` hides the actions column (prototype `{ actions: false }`). */
  actions?: boolean;
  loading?: boolean;
  loadingText?: string;
  error?: boolean;
  errorText?: string;
}) {
  const { can } = useAuth();
  const [rejecting, setRejecting] = useState<T | null>(null);
  const [correcting, setCorrecting] = useState<T | null>(null);
  const [reverting, setReverting] = useState<T | null>(null);
  const canRevert = actions && !readOnly && can("payment.confirm_collection");

  const revert = useMutation({
    mutationFn: (p: T) => revertPaymentCollection(p.id, C.revertForm.immediate),
    onSuccess: () => {
      toast(C.revertForm.done);
      onChanged();
    },
    onError: (e: Error) => {
      toast.error(e.message || C.failed);
      onChanged();
    },
  });

  const collect = useMutation({
    mutationFn: (p: T) => confirmPaymentCollection(p.id),
    onSuccess: (_, p) => {
      toastUndo(C.collected(methodLabel(p.method), tnd(p.amount)), () => revert.mutate(p));
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message || C.failed),
  });

  // Collected cheques and traites can go back to pending unless corrected or, for an advance,
  // already deducted from an issued invoice (the database enforces both).
  const revertable = (p: T) =>
    paymentState(p) === "collected" &&
    isPendingMethod(p.method) &&
    !!p.expected_collection_date &&
    !p.replacement_of_payment_id &&
    !p.reversal_of_payment_id;
  const advanceIds = canRevert
    ? payments.filter((p) => revertable(p) && !p.invoice_id).map((p) => p.id)
    : [];
  const { data: allocated } = useQuery({
    queryKey: ["payment-allocations", advanceIds],
    enabled: advanceIds.length > 0,
    queryFn: () => fetchIssuedAllocations(advanceIds),
  });

  const cols = actions ? 6 : 5;
  const message = (text: string, fault?: boolean) => (
    <tr>
      <td colSpan={cols} className="empty" style={fault ? { color: "var(--late)" } : undefined}>
        {text}
      </td>
    </tr>
  );

  const actionsFor = (p: T) => {
    if (!actions || readOnly) return null;
    const state = paymentState(p);
    const canCorrect =
      state === "collected"
        ? can("payment.reverse")
        : can("payment.void_pending") && can("payment.record");
    const correct: KebabItem = {
      label: C.correct,
      icon: RotateCcw,
      onSelect: () => setCorrecting(p),
    };
    if (state === "pending") {
      const items: KebabItem[] = [];
      if (can("payment.reject"))
        items.push({
          label: C.reject,
          icon: CircleX,
          danger: true,
          onSelect: () => setRejecting(p),
        });
      if (canCorrect) items.push(correct);
      const canCollect = can("payment.confirm_collection");
      if (!canCollect && !items.length) return null;
      return (
        <>
          {canCollect && (
            <button
              type="button"
              className="btn"
              style={{ height: 30 }}
              disabled={collect.isPending}
              onClick={() => collect.mutate(p)}
            >
              {C.confirm}
            </button>
          )}{" "}
          <Kebab items={items} />
        </>
      );
    }
    if (state === "collected") {
      const items: KebabItem[] = canCorrect ? [correct] : [];
      if (canRevert && revertable(p) && !allocated?.has(p.id))
        items.push({
          label: C.revertForm.title,
          icon: Undo2,
          danger: true,
          onSelect: () => setReverting(p),
        });
      return items.length ? <Kebab items={items} /> : null;
    }
    return null;
  };

  return (
    <>
      <table className="tbl">
        <thead>
          <tr>
            <th>{C.cols.payment}</th>
            <th className="m-hide">{C.cols.date}</th>
            <th className="m-hide">{C.cols.reference}</th>
            <th className="m-hide">{C.cols.state}</th>
            <th className="r">{C.cols.amount}</th>
            {actions && (
              <th className="m-hide">
                <span className="sr">{C.cols.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {loading
            ? message(loadingText ?? C.loading)
            : error
              ? message(errorText ?? C.loadError, true)
              : payments.length === 0
                ? message(emptyText)
                : payments.map((p) => {
                    const state = paymentState(p);
                    const Icon = ICON[normalizeMethod(p.method)];
                    const token = stateToken(PAYMENT_STATE, state);
                    const acts = actionsFor(p);
                    const docNode = doc?.(p);
                    const struck =
                      state === "rejected" || state === "voided" || state === "reversed";
                    const note = p.rejection_reason || p.void_reason;
                    return (
                      <tr key={p.id}>
                        <td>
                          <div className="cust">
                            <span
                              className="logo"
                              style={{ background: "#F1F1F1", color: "var(--ink-2)" }}
                            >
                              <Icon className="i" aria-hidden="true" />
                            </span>
                            <div>
                              {methodLabel(p.method)} ·{" "}
                              {p.payment_type === "deposit" ? C.advance : C.payment}
                              <small>
                                {showCustomer && p.customer ? `${p.customer} · ` : ""}
                                {docNode}
                              </small>
                              <span className="m-only m-sub">
                                <StateChip state={token} />
                                {state === "pending" &&
                                  ` · ${C.expected(dfmt(p.expected_collection_date))}`}
                              </span>
                            </div>
                          </div>
                          {state === "pending" && acts && <div className="m-acts">{acts}</div>}
                        </td>
                        <td className="m-hide doc">
                          {dfmt(p.paid_at)}
                          {state === "pending" && (
                            <small className="muted" style={{ display: "block" }}>
                              {C.expected(dfmt(p.expected_collection_date))}
                            </small>
                          )}
                        </td>
                        <td className="m-hide doc">
                          {p.reference ? `${p.bank_name ?? ""} n° ${p.reference}`.trim() : "—"}
                          {note && (
                            <small style={{ display: "block", color: "var(--late)" }}>{note}</small>
                          )}
                          {state === "rejected" && p.rejection_handled_at && (
                            <small className="muted" style={{ display: "block" }}>
                              {C.handled(dfmt(p.rejection_handled_at))}
                            </small>
                          )}
                        </td>
                        <td className="m-hide">
                          <StateChip state={token} />
                        </td>
                        <td
                          className="amt num"
                          style={
                            struck
                              ? {
                                  textDecoration: "line-through",
                                  color: "var(--muted-foreground)",
                                }
                              : undefined
                          }
                        >
                          {tnd(p.amount)}
                          {state === "collected" && acts && (
                            <span className="m-only m-kebab">{acts}</span>
                          )}
                        </td>
                        {actions && <td className="m-hide r">{acts}</td>}
                      </tr>
                    );
                  })}
        </tbody>
      </table>
      <RejectPaymentDrawer
        payment={rejecting}
        onClose={() => setRejecting(null)}
        onDone={onChanged}
      />
      <CorrectPaymentDrawer
        payment={correcting}
        onClose={() => setCorrecting(null)}
        onDone={onChanged}
      />
      <RevertCollectionDrawer
        payment={reverting}
        onClose={() => setReverting(null)}
        onDone={onChanged}
      />
    </>
  );
}

/** "Annuler l'encaissement": a collected cheque or traite goes back to "En attente". */
function RevertCollectionDrawer({
  payment,
  onClose,
  onDone,
}: {
  payment: PaymentRecord | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const V = C.revertForm;
  const [shown, setShown] = useState<PaymentRecord | null>(null);
  const [reason, setReason] = useState("");
  const [reasonErr, setReasonErr] = useState(false);
  if (payment && payment !== shown) {
    setShown(payment);
    setReason("");
    setReasonErr(false);
  }
  const p = payment ?? shown;
  const run = useMutation({
    mutationFn: () => revertPaymentCollection(p!.id, reason),
    onSuccess: () => {
      toast(V.done);
      onClose();
      onDone();
    },
    onError: (e: Error) => toast.error(e.message || C.failed),
  });
  const submit = () => {
    if (!reason.trim()) return setReasonErr(true);
    run.mutate();
  };
  return (
    <BDrawer
      open={!!payment}
      onOpenChange={(o) => !o && onClose()}
      title={V.title}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {V.back}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={run.isPending}
            onClick={submit}
          >
            {V.confirm}
          </button>
        </>
      }
    >
      {p && (
        <>
          <p style={{ margin: "0 0 12px" }}>
            {V.body(
              p.reference
                ? `${methodLabel(p.method)} ${p.bank_name ?? ""} n° ${p.reference}`.replace(
                    /\s+/g,
                    " ",
                  )
                : methodLabel(p.method),
              tnd(p.amount),
            )}
          </p>
          <div className="field">
            <label htmlFor="rv">{V.reason}</label>
            <input
              className="inp"
              id="rv"
              autoFocus
              value={reason}
              aria-invalid={reasonErr ? true : undefined}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonErr(false);
              }}
            />
            {reasonErr && (
              <span className="err" role="alert">
                {V.reasonMissing}
              </span>
            )}
          </div>
        </>
      )}
    </BDrawer>
  );
}

/** Prototype ACT.reject: "Marquer le chèque comme rejeté" / "Marquer la traite comme rejetée". */
function RejectPaymentDrawer({
  payment,
  onClose,
  onDone,
}: {
  payment: PaymentRecord | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const R = C.rejectForm;
  const [reason, setReason] = useState<string>(R.reasonDefault);
  const [shown, setShown] = useState<PaymentRecord | null>(null);
  // Keep the last payment while the drawer slides out; reset the reason for each new one.
  if (payment && payment !== shown) {
    setShown(payment);
    setReason(R.reasonDefault);
  }
  const p = payment ?? shown;
  const method = methodLabel(p?.method);
  const run = useMutation({
    mutationFn: () => rejectPayment(p!.id, reason, todayIso()),
    onSuccess: () => {
      toast(R.done(method));
      onClose();
      onDone();
    },
    onError: (e: Error) => toast.error(e.message || C.failed),
  });
  return (
    <BDrawer
      open={!!payment}
      onOpenChange={(o) => !o && onClose()}
      title={R.title(method)}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {C.form.cancel}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={run.isPending}
            onClick={() => run.mutate()}
          >
            {R.confirm(method)}
          </button>
        </>
      }
    >
      {p && (
        <>
          <p style={{ margin: "0 0 12px" }}>
            {p.reference ? `${p.bank_name ?? ""} n° ${p.reference}`.trim() : method} ·{" "}
            <b className="num">{tnd(p.amount)} TND</b>. {R.body}
          </p>
          <div className="field">
            <label htmlFor="rj">{R.reason}</label>
            <input
              className="inp"
              id="rj"
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </>
      )}
    </BDrawer>
  );
}

/**
 * Prototype ACT.correct. The entry stays in the history (collected → reversed by
 * `reverse_payment`, pending → voided by `void_payment`) and the right payment can be re-entered
 * with another amount, method or date. The replacement keeps the original state unless the method
 * changes the rule (a cheque or traite stays pending; a collected one stays collected).
 */
function CorrectPaymentDrawer({
  payment,
  onClose,
  onDone,
}: {
  payment: PaymentRecord | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const K = C.correctForm;
  const [shown, setShown] = useState<PaymentRecord | null>(null);
  const [reason, setReason] = useState("");
  const [reasonErr, setReasonErr] = useState(false);
  const [replace, setReplace] = useState(true);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [amount, setAmount] = useState("");
  const [amountErr, setAmountErr] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  if (payment && payment !== shown) {
    setShown(payment);
    setReason("");
    setReasonErr(false);
    setReplace(true);
    setMethod(normalizeMethod(payment.method));
    setAmount(asInput(Number(payment.amount)));
    setAmountErr(null);
    setDate(payment.paid_at?.slice(0, 10) ?? todayIso());
  }
  const p = payment ?? shown;

  const run = useMutation({
    mutationFn: async () => {
      const original = p!;
      const value = roundTnd(parseAmount(amount));
      const inst = isPendingMethod(method);
      if (paymentState(original) === "collected") {
        const expected =
          original.expected_collection_date ?? original.collected_at?.slice(0, 10) ?? date;
        await reversePayment(
          original.id,
          reason,
          replace
            ? {
                amount: value,
                method,
                paid_at: date,
                notes: original.notes ?? undefined,
                reference: inst ? (original.reference ?? undefined) : undefined,
                bank_name: inst ? (original.bank_name ?? undefined) : undefined,
                expected_collection_date: inst ? expected : undefined,
              }
            : undefined,
        );
        // A cheque or traite replacement starts pending in the database: confirm it again on the
        // original collection date so the corrected entry keeps its collected state.
        if (replace && inst) {
          const replacement = await fetchReplacementPayment(original.id);
          if (replacement?.status === "pending")
            await confirmPaymentCollection(
              replacement.id,
              original.collected_at?.slice(0, 10) ?? undefined,
            );
        }
        return;
      }
      await voidPayment(original.id, reason);
      if (!replace) return;
      const common = { amount: value, paid_at: date, method, notes: original.notes ?? "" };
      const instrument = inst
        ? {
            reference: original.reference ?? undefined,
            bank_name: original.bank_name ?? undefined,
            expected_collection_date: original.expected_collection_date ?? date,
          }
        : {};
      if (original.payment_type === "deposit" && original.quote_id)
        await recordQuoteDeposit({ quoteId: original.quote_id, ...common, ...instrument });
      else if (original.invoice_id)
        await createPayment({ invoiceId: original.invoice_id, ...common, ...instrument });
    },
    onSuccess: () => {
      toast(K.done);
      onClose();
      onDone();
    },
    onError: (e: Error) => {
      toast.error(e.message || C.failed);
      onDone();
    },
  });

  const submit = () => {
    setReasonErr(false);
    setAmountErr(null);
    if (!reason.trim()) return setReasonErr(true);
    if (replace && parseAmount(amount) <= 0) return setAmountErr(C.form.amountMissing);
    run.mutate();
  };

  const state = p ? stateToken(PAYMENT_STATE, paymentState(p)).label.toLowerCase() : "";
  return (
    <BDrawer
      open={!!payment}
      onOpenChange={(o) => !o && onClose()}
      title={K.title}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {C.form.cancel}
          </button>
          <button type="button" className="btn btn-dark" disabled={run.isPending} onClick={submit}>
            {K.confirm}
          </button>
        </>
      }
    >
      {p && (
        <>
          <p style={{ margin: "0 0 12px" }}>
            {K.body(tnd(p.amount), methodLabel(p.method), state)}
          </p>
          <div className="form">
            <div className="field">
              <label htmlFor="cm">{K.reason}</label>
              <input
                className="inp"
                id="cm"
                autoFocus
                value={reason}
                aria-invalid={reasonErr ? true : undefined}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonErr(false);
                }}
              />
              {reasonErr && (
                <span className="err" role="alert">
                  {K.reasonMissing}
                </span>
              )}
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={replace}
                onChange={(e) => setReplace(e.target.checked)}
              />
              <span>{K.replace}</span>
            </label>
            {replace && (
              <div className="form">
                <div className="field">
                  <span className="flabel">{C.form.method}</span>
                  <div className="segc" role="group" aria-label={C.form.method}>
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
                <div className="row-2">
                  <div className="field">
                    <label htmlFor="ca">{K.amount}</label>
                    <input
                      className="inp"
                      id="ca"
                      inputMode="decimal"
                      value={amount}
                      aria-invalid={amountErr ? true : undefined}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        setAmountErr(null);
                      }}
                    />
                    {amountErr && (
                      <span className="err" role="alert">
                        {amountErr}
                      </span>
                    )}
                  </div>
                  <div className="field">
                    <label htmlFor="cd">{C.form.received}</label>
                    <input
                      className="inp"
                      id="cd"
                      type="date"
                      max={todayIso()}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </BDrawer>
  );
}

type PaymentHistoryProps = {
  payments: PaymentRecord[];
  readOnly?: boolean;
  onChanged: () => void;
  /** Invoice or quote number shown under each payment. */
  doc?: (payment: PaymentRecord) => ReactNode;
  /** @deprecated kept for older callers; the prototype tab is the table only. */
  followups?: unknown[];
  invoicePaid?: number;
  pending?: number;
  remaining?: number;
  isFullyPaid?: boolean;
  onAddPayment?: () => void;
  onEditPayment?: (payment: PaymentRecord) => void;
};

/** Invoice "Paiements" tab (prototype finance.js `paiements`): the payment table. */
export function PaymentHistory({ payments, readOnly, onChanged, doc }: PaymentHistoryProps) {
  return (
    <div style={{ marginTop: 12 }}>
      <PaymentRows
        payments={payments}
        readOnly={readOnly}
        onChanged={onChanged}
        doc={doc}
        emptyText={C.empty}
      />
    </div>
  );
}
