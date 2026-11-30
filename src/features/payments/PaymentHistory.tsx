import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { StateChip } from "@/components/ui/state-chip";
import { Amount } from "@/components/ui/money-card";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { FOLLOW_UP_STATE, stateToken } from "@/shared/lib/state-tokens";
import type { PaymentRecord } from "./PaymentDialog";
import {
  PAYMENT_STATE_LABELS,
  methodLabel,
  paymentState,
  type PaymentState,
} from "./payment-states";
import {
  confirmPaymentCollection,
  rejectPayment,
  reversePayment,
  voidPayment,
} from "./payments.api";

const fmtD = (d: string | null | undefined) => (d ? format(new Date(d), "dd/MM/yyyy") : "-");

const STATE_TONE: Record<PaymentState, string> = {
  collected: "border-teal/40 bg-teal-soft text-teal-ink",
  pending: "border-amber/50 bg-amber-soft text-amber-ink",
  rejected: "border-red/40 bg-red-soft text-red",
  voided: "border-line bg-muted text-muted-foreground",
  reversed: "border-line bg-muted text-muted-foreground",
};

type PendingAction = { kind: "collect" | "reject" | "void" | "reverse"; payment: PaymentRecord };

const ACTION_COPY = {
  collect: {
    title: "Confirmer l'encaissement",
    description: "Le montant compte désormais comme payé.",
    confirm: "Confirmer l'encaissement",
    reason: null,
  },
  reject: {
    title: "Chèque ou traite rejeté(e)",
    description: "Le montant redevient non couvert. Le client devra payer autrement.",
    confirm: "Marquer rejeté",
    reason: "Motif du rejet (ex : provision insuffisante)",
  },
  void: {
    title: "Annuler cette saisie",
    description: "À utiliser pour une erreur de saisie. La ligne reste visible, barrée.",
    confirm: "Annuler la saisie",
    reason: "Motif (optionnel)",
  },
  reverse: {
    title: "Corriger un paiement encaissé",
    description:
      "Une contre-écriture liée annule son effet. Ressaisissez ensuite le bon paiement. Ce n'est pas un remboursement.",
    confirm: "Corriger",
    reason: "Motif de la correction *",
  },
} as const;

/** Payment rows with the actions allowed by their state. Shared by invoices and quote deposits. */
export function PaymentRows({
  payments,
  readOnly,
  onChanged,
  onEdit,
  emptyText,
}: {
  payments: PaymentRecord[];
  readOnly?: boolean;
  onChanged: () => void;
  onEdit?: (payment: PaymentRecord) => void;
  emptyText: string;
}) {
  const { can } = useAuth();
  const allowed = !readOnly && can("payment.record");
  const [action, setAction] = useState<PendingAction | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!action) return;
    const { kind, payment } = action;
    if (kind === "reverse" && !reason.trim())
      return toast.error("Indiquez le motif de la correction");
    setBusy(true);
    try {
      if (kind === "collect") await confirmPaymentCollection(payment.id);
      if (kind === "reject") await rejectPayment(payment.id, reason);
      if (kind === "void") await voidPayment(payment.id, reason);
      if (kind === "reverse") await reversePayment(payment.id, reason);
      toast.success(
        {
          collect: "Encaissement confirmé",
          reject: "Marqué rejeté",
          void: "Saisie annulée",
          reverse: "Paiement corrigé",
        }[kind],
      );
      setAction(null);
      setReason("");
      onChanged();
    } catch (e: any) {
      toast.error(e?.message ?? "L'opération a échoué");
    } finally {
      setBusy(false);
    }
  };

  if (payments.length === 0)
    return <div className="p-6 text-center text-sm text-muted-foreground">{emptyText}</div>;

  const copy = action ? ACTION_COPY[action.kind] : null;

  return (
    <>
      <ul className="divide-y divide-line">
        {payments.map((p) => {
          const state = paymentState(p);
          const inactive = state === "voided" || state === "reversed" || state === "rejected";
          const detail = [
            p.reference && `N° ${p.reference}`,
            p.bank_name,
            state === "pending" &&
              p.expected_collection_date &&
              `prévu le ${fmtD(p.expected_collection_date)}`,
            state === "rejected" && (p.rejection_reason || "rejeté"),
            state === "voided" && (p.void_reason || "saisie annulée"),
            p.notes,
          ].filter(Boolean);
          return (
            <li
              key={p.id}
              className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Amount
                    value={Number(p.amount)}
                    className={cn(
                      "text-base font-semibold",
                      inactive && "text-muted-foreground line-through",
                    )}
                  />
                  <span
                    className={cn(
                      "rounded-sm border px-1.5 py-0.5 text-[12px] font-medium",
                      STATE_TONE[state],
                    )}
                  >
                    {PAYMENT_STATE_LABELS[state]}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {methodLabel(p.method)} · {fmtD(p.paid_at)}
                  </span>
                </div>
                {detail.length > 0 && (
                  <div className="mt-0.5 truncate text-[13px] text-muted-foreground">
                    {detail.join(" · ")}
                  </div>
                )}
              </div>
              {allowed && (state === "pending" || state === "collected") && (
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  {state === "pending" && (
                    <>
                      <Button size="sm" onClick={() => setAction({ kind: "collect", payment: p })}>
                        Encaissé
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setAction({ kind: "reject", payment: p })}
                      >
                        Rejeté
                      </Button>
                      {onEdit && (
                        <Button size="sm" variant="ghost" onClick={() => onEdit(p)}>
                          Modifier
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setAction({ kind: "void", payment: p })}
                      >
                        Annuler
                      </Button>
                    </>
                  )}
                  {state === "collected" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setAction({ kind: "reverse", payment: p })}
                    >
                      Corriger
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <AlertDialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open) {
            setAction(null);
            setReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy?.title}</AlertDialogTitle>
            <AlertDialogDescription>{copy?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          {copy?.reason && (
            <div className="grid gap-1.5">
              <Label htmlFor="payment-action-reason">{copy.reason}</Label>
              <Input
                id="payment-action-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Retour</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                run();
              }}
            >
              {copy?.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

type PaymentHistoryProps = {
  payments: PaymentRecord[];
  followups: any[];
  invoicePaid: number;
  pending: number;
  remaining: number;
  isFullyPaid: boolean;
  readOnly?: boolean;
  onAddPayment: () => void;
  onEditPayment: (payment: PaymentRecord) => void;
  onChanged: () => void;
};

export function PaymentHistory({
  payments,
  followups,
  invoicePaid,
  pending,
  remaining,
  isFullyPaid,
  readOnly = false,
  onAddPayment,
  onEditPayment,
  onChanged,
}: PaymentHistoryProps) {
  const { can } = useAuth();
  const canAdd = !isFullyPaid && !readOnly && can("payment.record");
  return (
    <>
      <Card className="no-print">
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b p-4 text-sm font-medium">
            <span>Paiements</span>
            {canAdd && (
              <Button size="sm" variant="outline" onClick={onAddPayment}>
                <Plus className="me-1 size-4" />
                Ajouter
              </Button>
            )}
          </div>
          <PaymentRows
            payments={payments}
            readOnly={readOnly}
            onChanged={onChanged}
            onEdit={onEditPayment}
            emptyText="Aucun paiement enregistré pour cette facture."
          />
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 border-t bg-muted/30 p-3 text-sm">
            <dt>Encaissé</dt>
            <dd className="text-end">
              <Amount value={invoicePaid} className="font-medium" />
            </dd>
            {pending > 0 && (
              <>
                <dt className="text-muted-foreground">En attente</dt>
                <dd className="text-end text-muted-foreground">
                  <Amount value={pending} />
                </dd>
              </>
            )}
            <dt className="font-semibold">Reste à payer</dt>
            <dd className="text-end font-semibold">
              <Amount value={remaining} />
            </dd>
          </dl>
        </CardContent>
      </Card>

      <Card className="no-print">
        <CardContent className="p-0">
          <div className="border-b p-4 text-sm font-medium">Historique des relances</div>
          {followups.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Aucune relance enregistrée pour cette facture.
            </div>
          ) : (
            <div className="divide-y">
              {followups.map((f: any) => (
                <div key={f.id} className="flex gap-3 p-3 text-sm">
                  <div className="w-24 shrink-0 text-muted-foreground">{fmtD(f.created_at)}</div>
                  <div className="w-28 shrink-0">
                    <StateChip state={stateToken(FOLLOW_UP_STATE, f.status)} />
                  </div>
                  <div className="flex-1 truncate text-muted-foreground">
                    {(f.message ?? "").slice(0, 80)}
                    {(f.message?.length ?? 0) > 80 ? "..." : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="border-t p-3 text-end">
            <Link to="/follow-ups" className="text-sm text-primary hover:underline">
              Voir toutes les relances
            </Link>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
