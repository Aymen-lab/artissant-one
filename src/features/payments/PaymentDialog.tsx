import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { cn } from "@/lib/utils";
import { formatTND } from "@/shared/lib/format";
import { roundTnd, subtractTnd, sumTnd } from "@/shared/lib/money";
import { createPayment, recordQuoteDeposit, updatePayment } from "./payments.api";
import {
  PAYMENT_METHOD_LABELS,
  isPendingMethod,
  normalizeMethod,
  type PaymentMethod,
} from "./payment-states";
import { useInvoicePayments } from "./useInvoicePayments";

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
}

interface Props {
  /** Invoice payment. `paid` is collected money; `pending` counts against the cap too. */
  invoice?: { id: string; total: number; paid: number; pending?: number };
  /** Advance on an accepted quote, capped at `remaining` (total − collected − pending). */
  deposit?: { quoteId: string; remaining: number };
  /** Edit a pending cheque or traite (collected entries are corrected, not edited). */
  payment?: PaymentRecord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const METHOD_OPTIONS = (Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((value) => ({
  value,
  label: PAYMENT_METHOD_LABELS[value],
}));

const today = () => format(new Date(), "yyyy-MM-dd");

export function PaymentDialog({ invoice, deposit, payment, open, onOpenChange, onSuccess }: Props) {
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
  const pendingAmount = invoice?.pending ?? loadedPending ?? 0;
  const ceiling = deposit
    ? roundTnd(deposit.remaining + editing)
    : Math.max(0, subtractTnd(invoice?.total ?? 0, invoice?.paid ?? 0, pendingAmount) + editing);

  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState(today());
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reference, setReference] = useState("");
  const [bank, setBank] = useState("");
  const [expected, setExpected] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ready = !(needsPending && pendingLoading);

  useEffect(() => {
    if (!open || !ready) return;
    setAmount(payment ? String(payment.amount) : ceiling > 0 ? String(ceiling) : "");
    setPaidAt(payment?.paid_at?.slice(0, 10) ?? today());
    setMethod(normalizeMethod(payment?.method ?? "cash"));
    setReference(payment?.reference ?? "");
    setBank(payment?.bank_name ?? "");
    setExpected(payment?.expected_collection_date ?? "");
    setNote(payment?.notes ?? "");
    setError(null);
    // ceiling only seeds the amount when the sheet opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, payment, ready]);

  const pendingMethod = isPendingMethod(method);
  const value = Number(amount.replace(",", "."));

  const validate = () => {
    if (!Number.isFinite(value) || value <= 0) return "Le montant doit être supérieur à 0";
    if (value > ceiling + 0.0005)
      return `Le montant dépasse le reste à couvrir (${formatTND(ceiling)})`;
    if (pendingMethod && !isEdit && !expected)
      return "Indiquez la date d'encaissement prévue du chèque ou de la traite";
    return null;
  };

  const save = async () => {
    const v = validate();
    if (v) return setError(v);
    setBusy(true);
    const common = { amount: roundTnd(value), paid_at: paidAt, method, notes: note };
    const instrument = pendingMethod
      ? { reference, bank_name: bank, expected_collection_date: expected }
      : {};
    try {
      if (isEdit) await updatePayment({ id: payment!.id, ...common });
      else if (deposit)
        await recordQuoteDeposit({ quoteId: deposit.quoteId, ...common, ...instrument });
      else await createPayment({ invoiceId: invoice!.id, ...common, ...instrument });
      toast.success(
        isEdit
          ? "Paiement modifié"
          : pendingMethod
            ? "Enregistré en attente d'encaissement"
            : "Paiement encaissé",
      );
      if (invoice) invalidateInvoicePayments();
      onSuccess?.();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message || "Erreur lors de l'enregistrement");
    } finally {
      setBusy(false);
    }
  };

  const quick = [
    { label: "Tout le reste", value: ceiling },
    { label: "50 %", value: roundTnd(ceiling / 2) },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEdit
              ? "Modifier le paiement"
              : deposit
                ? "Enregistrer un acompte"
                : "Enregistrer un paiement"}
          </DialogTitle>
          <DialogDescription>
            Reste à couvrir :{" "}
            <span className="font-medium text-foreground">{formatTND(ceiling)}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label>Mode de paiement</Label>
            <ChoiceChips
              label="Mode de paiement"
              value={method}
              options={METHOD_OPTIONS}
              onChange={(m) => {
                setMethod(m);
                setError(null);
              }}
            />
            {pendingMethod && (
              <p className="text-[13px] text-muted-foreground">
                Reste « en attente » jusqu'à l'encaissement : il ne compte pas encore comme payé.
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="payment-amount">Montant (TND)</Label>
            {!isEdit && ceiling > 0 && (
              <div className="flex gap-2">
                {quick.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => {
                      setAmount(String(q.value));
                      setError(null);
                    }}
                    className={cn(
                      "flex-1 rounded-sm border border-line-strong px-2 py-1.5 text-xs hover:bg-hover",
                      Math.abs(value - q.value) < 0.0005 &&
                        "border-ink bg-ink text-paper hover:bg-ink",
                    )}
                  >
                    {q.label}
                    <span className="block font-semibold tabular-nums">{formatTND(q.value)}</span>
                  </button>
                ))}
              </div>
            )}
            <Input
              id="payment-amount"
              inputMode="decimal"
              value={amount}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "payment-error" : undefined}
              onChange={(e) => {
                setAmount(e.target.value);
                setError(null);
              }}
              className="money text-[17px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="payment-date">{pendingMethod ? "Reçu le" : "Payé le"}</Label>
              <Input
                id="payment-date"
                type="date"
                max={today()}
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
              />
            </div>
            {pendingMethod && !isEdit && (
              <div className="grid gap-1.5">
                <Label htmlFor="payment-expected">Encaissement prévu *</Label>
                <Input
                  id="payment-expected"
                  type="date"
                  value={expected}
                  onChange={(e) => {
                    setExpected(e.target.value);
                    setError(null);
                  }}
                />
              </div>
            )}
          </div>

          {pendingMethod && !isEdit && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="payment-ref">
                  N° {method === "traite" ? "de traite" : "de chèque"}
                </Label>
                <Input
                  id="payment-ref"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="payment-bank">Banque</Label>
                <Input id="payment-bank" value={bank} onChange={(e) => setBank(e.target.value)} />
              </div>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="payment-note">Note (optionnel)</Label>
            <Textarea
              id="payment-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </div>

          {error && (
            <p id="payment-error" role="alert" className="text-[13px] text-red">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button onClick={save} disabled={busy || !ready}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
