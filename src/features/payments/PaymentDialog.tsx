import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { BDrawer } from "@/shared/components/BDrawer";
import { Logo } from "@/shared/bplus";
import { tnd, todayIso } from "@/shared/lib/format";
import { roundTnd, subtractTnd, sumTnd } from "@/shared/lib/money";
import {
  createPayment,
  fetchPaymentTarget,
  recordQuoteDeposit,
  updatePayment,
} from "./payments.api";
import {
  PAYMENT_METHOD_LABELS,
  isPendingMethod,
  normalizeMethod,
  type PaymentMethod,
} from "./payment-states";
import { useInvoicePayments } from "./useInvoicePayments";
import { PAYMENTS_COPY } from "./payments.copy";

const C = PAYMENTS_COPY.form;

export interface PaymentRecord {
  id: string;
  amount: number;
  paid_at: string;
  method: string | null;
  notes: string | null;
  status?: string | null;
  reference?: string | null;
  bank_name?: string | null;
  expected_collection_date?: string | null;
  collected_at?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
  voided_at?: string | null;
  void_reason?: string | null;
  /** "deposit" (acompte) or "invoice_payment". */
  payment_type?: string | null;
  invoice_id?: string | null;
  quote_id?: string | null;
  /** A rejected instrument whose follow-up action was closed ("Marquer comme traité"). */
  rejection_handled_at?: string | null;
  replacement_of_payment_id?: string | null;
  reversal_of_payment_id?: string | null;
}

interface Props {
  /** Invoice payment. `paid` is collected money; `pending` counts against the cap too. */
  invoice?: { id: string; total: number; paid: number; pending?: number };
  /**
   * Advance on an accepted quote, capped at `remaining` (total − collected − pending).
   * `total` (contract TTC) feeds the "50 % du total" chip; `suggested` the prefilled amount.
   */
  deposit?: { quoteId: string; remaining: number; total?: number; suggested?: number };
  /** Edit a pending cheque or traite (collected entries are corrected, not edited). */
  payment?: PaymentRecord;
  /** Header line of the drawer; loaded from the invoice or quote when omitted. */
  customer?: string;
  docLabel?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const METHODS = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[];

/** Amount as typed in the prototype inputs: "1234,500" (no group separators). */
const asInput = (v: number) => tnd(v).replace(/\s/g, "");
const parseAmount = (s: string) => parseFloat(s.replace(/\s/g, "").replace(",", ".")) || 0;

/** The prototype payment drawer (finance.js paymentForm) for invoices and advances. */
export function PaymentDialog({
  invoice,
  deposit,
  payment,
  customer,
  docLabel,
  open,
  onOpenChange,
  onSuccess,
}: Props) {
  const { invalidateInvoicePayments } = useInvoicePayments(invoice?.id ?? "");
  const isEdit = !!payment;
  const editing = isEdit ? Number(payment!.amount) : 0;
  // Callers that do not know the pending cheques/traites (e.g. the invoice list) get them here, so the
  // suggested amount never exceeds what the database will accept (cap = collected + pending).
  const needsPending = open && !!invoice && invoice.pending === undefined;
  const { data: loadedPending, isLoading: pendingLoading } = useQuery({
    queryKey: ["invoice-pending", invoice?.id],
    enabled: needsPending,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select("amount")
        .eq("invoice_id", invoice!.id)
        .eq("status", "pending");
      if (error) throw error;
      return sumTnd((data ?? []).map((p) => p.amount));
    },
  });
  const target = invoice
    ? ({ kind: "invoice", id: invoice.id } as const)
    : deposit
      ? ({ kind: "quote", id: deposit.quoteId } as const)
      : null;
  const needsTarget = open && !!target && (!customer || (!!deposit && deposit.total == null));
  const { data: loadedTarget } = useQuery({
    queryKey: ["payment-target", target?.kind, target?.id],
    enabled: needsTarget,
    queryFn: () => fetchPaymentTarget(target!),
  });

  const pendingAmount = invoice?.pending ?? loadedPending ?? 0;
  const cap = deposit
    ? roundTnd(deposit.remaining + editing)
    : Math.max(0, subtractTnd(invoice?.total ?? 0, invoice?.paid ?? 0, pendingAmount) + editing);
  const baseTotal = invoice?.total ?? deposit?.total ?? loadedTarget?.total ?? 0;
  const name = customer ?? loadedTarget?.customer ?? "";
  const doc = docLabel ?? loadedTarget?.doc ?? (invoice ? PAYMENTS_COPY.draft : "");

  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState(todayIso());
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reference, setReference] = useState("");
  const [bank, setBank] = useState("");
  const [expected, setExpected] = useState("");
  const [note, setNote] = useState("");
  const [amountErr, setAmountErr] = useState<string | null>(null);
  const [expectedErr, setExpectedErr] = useState(false);
  const [busy, setBusy] = useState(false);
  // One id per opening of the drawer: a double tap or a network retry cannot record the payment twice.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  const ready = !(needsPending && pendingLoading);

  useEffect(() => {
    if (!open || !ready) return;
    setRequestId(crypto.randomUUID());
    const suggested = payment
      ? Number(payment.amount)
      : deposit?.suggested != null
        ? Math.min(cap, deposit.suggested)
        : cap;
    setAmount(suggested > 0 ? asInput(suggested) : "");
    setPaidAt(payment?.paid_at?.slice(0, 10) ?? todayIso());
    setMethod(normalizeMethod(payment?.method ?? "cash"));
    setReference(payment?.reference ?? "");
    setBank(payment?.bank_name ?? "");
    setExpected(payment?.expected_collection_date ?? "");
    setNote(payment?.notes ?? "");
    setAmountErr(null);
    setExpectedErr(false);
    // cap only seeds the amount when the drawer opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, payment, ready]);

  const inst = isPendingMethod(method);
  const methodName = PAYMENT_METHOD_LABELS[method];

  const save = async () => {
    const value = parseAmount(amount);
    setAmountErr(null);
    setExpectedErr(false);
    if (value <= 0) return setAmountErr(C.amountMissing);
    if (value > cap + 0.0005) return setAmountErr(C.overCap(tnd(cap)));
    if (inst && !isEdit && !expected) return setExpectedErr(true);
    setBusy(true);
    const common = { amount: roundTnd(value), paid_at: paidAt, method, notes: note };
    const instrument = inst
      ? { reference, bank_name: bank, expected_collection_date: expected }
      : {};
    try {
      if (isEdit) await updatePayment({ id: payment!.id, ...common });
      else if (deposit)
        await recordQuoteDeposit({ quoteId: deposit.quoteId, ...common, ...instrument, requestId });
      else await createPayment({ invoiceId: invoice!.id, ...common, ...instrument, requestId });
      toast(isEdit ? C.savedEdit : inst ? C.savedPending(methodName) : C.savedCollected);
      if (invoice) invalidateInvoicePayments();
      onSuccess?.();
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error)?.message || PAYMENTS_COPY.failed);
    } finally {
      setBusy(false);
    }
  };

  const title = isEdit ? C.titleEdit : deposit ? C.titleAdvance : C.titlePayment;

  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            {C.cancel}
          </button>
          <button
            type="button"
            className="btn btn-dark"
            disabled={busy || !ready}
            onClick={() => void save()}
          >
            {busy ? C.saving : C.save}
          </button>
        </>
      }
    >
      <div className="cust" style={{ marginBottom: 14 }}>
        {name && <Logo name={name} />}
        <div>
          {name}
          <small>
            {doc ? `${doc} · ` : ""}
            {C.uncovered(tnd(cap))}
          </small>
        </div>
      </div>
      <div className="form">
        <div className="field">
          <span className="flabel">{C.method}</span>
          <div className="segc" role="group" aria-label={C.method}>
            {METHODS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === method}
                onClick={() => {
                  setMethod(m);
                  setExpectedErr(false);
                }}
              >
                {PAYMENT_METHOD_LABELS[m]}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="pa">{C.amount}</label>
          <input
            className="inp num"
            id="pa"
            inputMode="decimal"
            autoFocus
            value={amount}
            aria-invalid={amountErr ? true : undefined}
            aria-describedby={amountErr ? "paErr" : undefined}
            onChange={(e) => {
              setAmount(e.target.value);
              setAmountErr(null);
            }}
          />
          {!isEdit && (
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className="chip" onClick={() => setAmount(asInput(cap))}>
                {C.all}
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => setAmount(asInput(Math.min(cap, roundTnd(baseTotal / 2))))}
              >
                {C.half}
              </button>
            </div>
          )}
          {amountErr && (
            <span className="err" id="paErr" role="alert">
              {amountErr}
            </span>
          )}
        </div>
        <div className="row-2">
          <div className="field">
            <label htmlFor="pd">{C.received}</label>
            <input
              className="inp"
              id="pd"
              type="date"
              max={todayIso()}
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
            />
          </div>
          {inst && !isEdit && (
            <div className="field">
              <label htmlFor="pe">{C.expected}</label>
              <input
                className="inp"
                id="pe"
                type="date"
                value={expected}
                aria-invalid={expectedErr ? true : undefined}
                onChange={(e) => {
                  setExpected(e.target.value);
                  setExpectedErr(false);
                }}
              />
              {expectedErr && (
                <span className="err" role="alert">
                  {C.expectedMissing}
                </span>
              )}
            </div>
          )}
        </div>
        {inst && !isEdit && (
          <div className="row-2">
            <div className="field">
              <label htmlFor="pr">{C.number}</label>
              <input
                className="inp"
                id="pr"
                inputMode="numeric"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pb">{C.bank}</label>
              <input
                className="inp"
                id="pb"
                placeholder={C.bankPlaceholder}
                value={bank}
                onChange={(e) => setBank(e.target.value)}
              />
            </div>
          </div>
        )}
        <div className="field">
          <label htmlFor="pn">{C.note}</label>
          <input className="inp" id="pn" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="hint muted" style={{ margin: 0, fontSize: 12.5 }}>
          {inst ? C.hintPending : C.hintImmediate}
        </p>
      </div>
    </BDrawer>
  );
}
